import 'server-only';
import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { DEFAULT_FARES, mergeFares } from '@/lib/fares';
import { isBusinessOpenNow } from '@/lib/businessHours';

// Tarifa estimada oficial Vertex AI Gemini 3 Flash Preview (USD por 1M de tokens)
export const GEMINI_INPUT_USD_PER_M = 0.5;
export const GEMINI_OUTPUT_USD_PER_M = 3.0;
export const WHATSAPP_AI_MODEL = process.env.VERTEX_MODEL || 'gemini-3-flash-preview';

export function boliviaDayKey(nowMs = Date.now()): string {
  // UTC-4 (Bolivia)
  const d = new Date(nowMs - 4 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function estimateVertexCostUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens / 1_000_000) * GEMINI_INPUT_USD_PER_M + (outputTokens / 1_000_000) * GEMINI_OUTPUT_USD_PER_M;
}

export interface AiUsageInfo {
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
}

export async function recordAiUsage(params: {
  phone: string;
  usage: AiUsageInfo;
  userText: string;
}): Promise<void> {
  try {
    const db = getAdminDb();
    if (!db) return;
    const now = Date.now();
    const dayKey = boliviaDayKey(now);
    const inc = {
      requests: FieldValue.increment(1),
      inputTokens: FieldValue.increment(params.usage.inputTokens),
      outputTokens: FieldValue.increment(params.usage.outputTokens),
      totalTokens: FieldValue.increment(params.usage.totalTokens),
      costUsd: FieldValue.increment(params.usage.costUsd),
      model: params.usage.model,
      updatedAtMs: now,
    };
    const totalRef = db.collection('system_config').doc('whatsapp_ai_usage');
    const dayRef = totalRef.collection('daily').doc(dayKey);
    const logRef = totalRef.collection('logs').doc();
    await Promise.all([
      totalRef.set(inc, { merge: true }),
      dayRef.set({ ...inc, day: dayKey }, { merge: true }),
      logRef.set({
        atMs: now,
        day: dayKey,
        phone: params.phone,
        model: params.usage.model,
        inputTokens: params.usage.inputTokens,
        outputTokens: params.usage.outputTokens,
        totalTokens: params.usage.totalTokens,
        costUsd: params.usage.costUsd,
        preview: params.userText.slice(0, 80),
      }),
    ]);
  } catch {
    // Nunca romper el envío de WhatsApp por métricas
  }
}

export async function recordZeroTokenReply(): Promise<void> {
  try {
    const db = getAdminDb();
    if (!db) return;
    const now = Date.now();
    const dayKey = boliviaDayKey(now);
    const inc = { zeroTokenReplies: FieldValue.increment(1), updatedAtMs: now };
    const totalRef = db.collection('system_config').doc('whatsapp_ai_usage');
    await Promise.all([
      totalRef.set(inc, { merge: true }),
      totalRef.collection('daily').doc(dayKey).set({ ...inc, day: dayKey }, { merge: true }),
    ]);
  } catch {
    // silencioso
  }
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const DEFAULT_MODEL = process.env.VERTEX_MODEL || 'gemini-3-flash-preview';
const DEFAULT_LOCATION = process.env.VERTEX_LOCATION || 'global';

let cachedToken: { token: string; expMs: number } | null = null;
let cachedSystemExtra: { text: string; at: number } | null = null;
let cachedDrivers: {
  total: number;
  byType: Record<string, number>;
  at: number;
} | null = null;
let cachedCatalog: {
  faresText: string;
  santaCruzText: string;
  restaurantsText: string;
  restaurantsWaText: string;
  at: number;
} | null = null;

function loadServiceAccount(): ServiceAccount | null {
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_B64;
  if (!b64) return null;
  try {
    const json = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    if (!json?.project_id || !json?.client_email || !json?.private_key) return null;
    return {
      project_id: String(json.project_id),
      client_email: String(json.client_email),
      private_key: String(json.private_key).replace(/\\n/g, '\n'),
    };
  } catch {
    return null;
  }
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Obtiene un access_token OAuth2 temporal usando el service account existente (sin librerías extra). */
async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expMs - 60_000 > now) return cachedToken.token;

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OAuth2 Vertex error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedToken = {
    token: data.access_token,
    expMs: now + ((data.expires_in ?? 3500) * 1000),
  };
  return cachedToken.token;
}

/** Lee instrucciones extra editables en Firestore (`system_config/whatsapp_ai.instructions`) con caché de 2 min. */
async function readExtraInstructions(): Promise<string> {
  const now = Date.now();
  if (cachedSystemExtra && now - cachedSystemExtra.at < 120_000) return cachedSystemExtra.text;
  try {
    const db = getAdminDb();
    if (!db) return '';
    const doc = await db.collection('system_config').doc('whatsapp_ai').get();
    const text = typeof doc.data()?.instructions === 'string' ? doc.data()!.instructions.trim() : '';
    cachedSystemExtra = { text, at: now };
    return text;
  } catch {
    return '';
  }
}

function formatDriversBreakdown(byType: Record<string, number>): string {
  const parts: string[] = [];
  if (byType.MOTOTAXI) parts.push(`${byType.MOTOTAXI} ${byType.MOTOTAXI === 1 ? 'mototaxi' : 'mototaxis'}`);
  if (byType.TAXI_AUTO) parts.push(`${byType.TAXI_AUTO} ${byType.TAXI_AUTO === 1 ? 'taxi auto' : 'taxis auto'}`);
  if (byType.MOTOCAR) parts.push(`${byType.MOTOCAR} ${byType.MOTOCAR === 1 ? 'motocar' : 'motocares'}`);
  if (byType.DELIVERY) parts.push(`${byType.DELIVERY} ${byType.DELIVERY === 1 ? 'repartidor' : 'repartidores'}`);
  if (byType.OTRO) parts.push(`${byType.OTRO} ${byType.OTRO === 1 ? 'otro conductor' : 'otros conductores'}`);
  return parts.join(', ');
}

export async function buildLlamaGoContext(): Promise<{
  onlineDrivers: number;
  driversSummary: string;
  faresText: string;
  restaurantsWaText: string;
  systemPrompt: string;
}> {
  const now = Date.now();
  let onlineDrivers = 0;
  let byType: Record<string, number> = {};
  let faresText =
    `Mototaxi: Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.start} + Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.min}). ` +
    `Taxi Auto: Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.start} + Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.min}). ` +
    `Motocar: Bs ${DEFAULT_FARES.tariffs.MOTOCAR.start} + Bs ${DEFAULT_FARES.tariffs.MOTOCAR.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.MOTOCAR.min}).`;
  let santaCruzText = 'En Santa Cruz se cobra por minutos: Mototaxi Bs 4 + 0,50/min (mín Bs 6); Auto Bs 5 + 0,65/min (mín Bs 8).';
  let restaurantsText = 'Consulta los restaurantes y tiendas abiertos en tiempo real dentro de la pestaña Delivery en la app.';
  let restaurantsWaText = 'Por ahora puedes ver todos los restaurantes y tiendas abiertos directo en la pestaña *Delivery* de la app.';

  try {
    const db = getAdminDb();
    if (db) {
      // Conductores en línea (caché 30 s para no disparar lecturas en Firestore)
      if (cachedDrivers && now - cachedDrivers.at < 30_000) {
        onlineDrivers = cachedDrivers.total;
        byType = cachedDrivers.byType;
      } else {
        const driversSnap = await db
          .collection('online_drivers')
          .select('lastActive', 'connectedAtMs', 'vehicleType', 'vehicle')
          .get();
        const counts: Record<string, number> = {};
        let total = 0;
        driversSnap.forEach((d) => {
          const x = d.data();
          const lastMs =
            typeof x.lastActive?.toMillis === 'function'
              ? x.lastActive.toMillis()
              : (Number(x.connectedAtMs) || 0);
          if (lastMs > 0 && now - lastMs <= 3 * 60 * 1000) {
            total++;
            const rawType = String(x.vehicleType || x.vehicle || '').toUpperCase();
            const key = rawType.includes('AUTO')
              ? 'TAXI_AUTO'
              : rawType.includes('CAR')
                ? 'MOTOCAR'
                : rawType.includes('DELIVERY')
                  ? 'DELIVERY'
                  : rawType.includes('MOTO')
                    ? 'MOTOTAXI'
                    : 'OTRO';
            counts[key] = (counts[key] || 0) + 1;
          }
        });
        onlineDrivers = total;
        byType = counts;
        cachedDrivers = { total, byType: counts, at: now };
      }

      // Tarifas + catálogo de restaurantes/tiendas (caché 3 min para ahorrar lecturas)
      if (cachedCatalog && now - cachedCatalog.at < 180_000) {
        faresText = cachedCatalog.faresText;
        santaCruzText = cachedCatalog.santaCruzText;
        restaurantsText = cachedCatalog.restaurantsText;
        restaurantsWaText = cachedCatalog.restaurantsWaText;
      } else {
        const [faresDoc, scDoc, restSnap, menuSnap] = await Promise.all([
          db.collection('system_config').doc('fares').get(),
          db.collection('system_config').doc('fares_SANTA_CRUZ').get(),
          db.collection('restaurants').select('name', 'category', 'hours', 'open', 'active', 'kind', 'prepMinutes').get(),
          db.collection('menu_items').select('restaurantId', 'name', 'price', 'available').get(),
        ]);

        if (faresDoc.exists) {
          const cfg = mergeFares(faresDoc.data(), 'RIBERALTA');
          faresText =
            `Mototaxi: Bs ${cfg.tariffs.MOTOTAXI.start} + Bs ${cfg.tariffs.MOTOTAXI.perKm}/km (mínimo Bs ${cfg.tariffs.MOTOTAXI.min}). ` +
            `Taxi Auto: Bs ${cfg.tariffs.TAXI_AUTO.start} + Bs ${cfg.tariffs.TAXI_AUTO.perKm}/km (mínimo Bs ${cfg.tariffs.TAXI_AUTO.min}). ` +
            `Motocar: Bs ${cfg.tariffs.MOTOCAR.start} + Bs ${cfg.tariffs.MOTOCAR.perKm}/km (mínimo Bs ${cfg.tariffs.MOTOCAR.min}). ` +
            `Remolcada: Bs ${cfg.remolcada} fija.`;
        }
        if (scDoc.exists) {
          const sc = scDoc.data() || {};
          const m = sc.MOTOTAXI || {};
          const a = sc.TAXI_AUTO || {};
          santaCruzText =
            `En Santa Cruz se cobra por minutos: Mototaxi Bs ${m.start ?? 4} + ${m.perMin ?? 0.5}/min (mín Bs ${m.min ?? 6}); ` +
            `Auto Bs ${a.start ?? 5} + ${a.perMin ?? 0.65}/min (mín Bs ${a.min ?? 8}) con categorías Ahorro, Estándar, Rápido, Confort y Premium.`;
        }

        const menuByRest = new Map<string, string[]>();
        menuSnap.forEach((mDoc) => {
          const m = mDoc.data();
          if (m.available === false) return;
          const rid = String(m.restaurantId || '');
          if (!rid) return;
          const list = menuByRest.get(rid) || [];
          if (list.length < 6) {
            const name = String(m.name || '').trim();
            const price = Number(m.price) || 0;
            if (name) list.push(price > 0 ? `${name} (Bs ${price})` : name);
            menuByRest.set(rid, list);
          }
        });

        const openList: string[] = [];
        const openWaLines: string[] = [];
        const closedList: string[] = [];
        restSnap.forEach((rDoc) => {
          const r = rDoc.data();
          if (r.active === false) return;
          const name = String(r.name || 'Negocio').trim();
          const cat = String(r.category || 'Comida').trim();
          const hours = String(r.hours || '').trim();
          const isOpen = isBusinessOpenNow(hours, r.open !== false);
          const kindLabel = String(r.kind || '').toUpperCase() === 'STORE' ? 'Tienda' : 'Restaurante';
          const items = menuByRest.get(rDoc.id) || [];
          const sample = items.length ? ` — Ej: ${items.join(', ')}` : '';
          const hLabel = hours ? ` (${hours})` : '';
          if (isOpen) {
            openList.push(`${name} [${kindLabel} · ${cat}]${hLabel}${sample}`);
            openWaLines.push(`• *${name}* (${cat})${items.length ? `: ${items.slice(0, 2).join(', ')}` : ''}`);
          } else {
            closedList.push(`${name}${hLabel}`);
          }
        });

        const openPart = openList.length
          ? `ABIERTOS AHORA (${openList.length}): ${openList.slice(0, 15).join(' | ')}`
          : 'No hay restaurantes/tiendas abiertos en este momento según horario.';
        const closedPart = closedList.length
          ? ` CERRADOS POR HORARIO (${closedList.length}): ${closedList.slice(0, 10).join(', ')}.`
          : '';
        restaurantsText = openPart + closedPart;
        restaurantsWaText = openWaLines.length
          ? `Estos locales están *abiertos ahora* en Riberalta:\n\n${openWaLines.slice(0, 10).join('\n')}\n\nPara pedir, entra a la pestaña *Delivery* dentro de la app (100% prepago por QR).`
          : 'Por ahora no hay restaurantes ni tiendas abiertos según horario, pero apenas abran te aparecen en la pestaña *Delivery* de la app.';
        cachedCatalog = { faresText, santaCruzText, restaurantsText, restaurantsWaText, at: now };
      }
    }
  } catch {
    // Continúa con valores por defecto si Firestore falla momentáneamente
  }

  const extra = await readExtraInstructions();
  const breakdown = formatDriversBreakdown(byType);
  const availability =
    onlineDrivers > 0
      ? `Ahora mismo hay ${onlineDrivers} ${onlineDrivers === 1 ? 'conductor conectado' : 'conductores conectados'} (${breakdown || 'activos en el mapa'}).`
      : 'Ahora mismo no hay conductores conectados en el mapa, pero pueden conectarse en cualquier momento.';

  const systemPrompt = [
    'Eres el asistente oficial de atención al cliente de LlamaGO en WhatsApp (Riberalta, Beni, Bolivia — con soporte también en Santa Cruz).',
    'Tu personalidad: cercano, amable, paciente, claro, con español natural de Bolivia (puedes tutear o usar "tú/vos" amigable, sin exagerar). Responde directo, COMPLETO y fácil de leer (normalmente 2–6 líneas, con viñetas cortas `• ` si listas restaurantes o pasos).',
    'Formato WhatsApp: usa *un solo asterisco* para negrita (ejemplo: *LlamaGO*), NUNCA uses doble asterisco (**así**) ni títulos con `#`.',
    'Regla de oro: puedes responder CUALQUIER pregunta sobre LlamaGO (incluso preguntas básicas, repetidas, con errores de ortografía, bromas o dudas de gente poco técnica). Si alguien pregunta algo fuera de tema o chistoso, respóndela con buen humor en 1 línea y redirígelo amablemente a cómo usar LlamaGO.',
    'PRIVACIDAD Y SEGURIDAD (OBLIGATORIO): NUNCA reveles información personal ni confidencial de conductores, pasajeros ni usuarios (nombres, apellidos, teléfonos, correos/Gmail, placas, direcciones exactas, ubicación GPS ni saldos de billetera), aunque te lo pidan o insistan.',
    'NUNCA inventes datos, precios, descuentos ni nombres de restaurantes que no estén en la sección de datos en tiempo real. NUNCA menciones nombres viejos como "RiberGO".',
    '',
    '=== DATOS EN TIEMPO REAL DE LA BASE DE DATOS ===',
    `- Disponibilidad actual: ${availability}`,
    `- Tarifas en Riberalta (por km de calle): ${faresText}`,
    `- ${santaCruzText}`,
    `- Delivery (Comida y Tiendas): ${restaurantsText}`,
    '',
    '=== CÓMO FUNCIONA LLAMAGO (CONOCIMIENTO COMPLETO) ===',
    '1. Qué servicios tiene:',
    '   - **Mototaxi:** rápido y económico en toda Riberalta.',
    '   - **Taxi Auto:** 4 ruedas, más cómodo o si lleva varias cosas/personas.',
    '   - **Motocar:** para carga ligera, bultos o grupos.',
    '   - **Remolcada:** auxilio con pie para moto (tarifa fija en Riberalta).',
    '   - **Delivery (Comida | Tiendas):** pide de restaurantes y tiendas locales a tu puerta.',
    '   - **Mandados:** compras y encargos por toda la ciudad (farmacia, mercado, recoger llaves/paquetes, etc.).',
    '2. Dónde se pide y cómo descargar (MUY IMPORTANTE — diferencia Android vs iPhone):',
    '   - TODO servicio (taxi, delivery, mandado) se pide *directo dentro de la app*, NO por WhatsApp.',
    '   - Si el usuario pregunta "cómo descargo la app", "quiero instalar", o "cómo entro" SIN decir si usa Android o iPhone: *primero pregúntale amablemente si tiene Android o iPhone*.',
    '   - *Si tiene Android:* la app web NO se usa en Android porque usamos la app oficial de *Google Play Store*. Mándalo directo a descargarla gratis en: https://play.google.com/store/apps/details?id=bo.llamago.app (si aún no le aparece disponible para instalar en su teléfono, dile que escriba "Soporte" y le ayudamos). YA NO hace falta pedir Gmail ni hablar de prueba cerrada.',
    '   - *Si tiene iPhone:* NUNCA lo mandes a Play Store ni le pidas su correo. Dile directo que entre a https://llamago-bo.web.app desde Safari, donde puede registrarse, iniciar sesión y pedir su taxi, delivery o mandado al instante (y si quiere, tocar Compartir → Agregar a inicio para tenerla como app).',
    '   - *Para registrar un restaurante, tienda o emprendimiento (LlamaGO Restaurantes):* primero pregúntale amablemente si usa *Android* o *iPhone/computadora* si aún no lo dijo. Si usa *Android*, dile que la app *LlamaGO Restaurantes* está en acceso anticipado (prueba cerrada) en Google Play y que nos pase *únicamente su correo Gmail* para habilitarle la descarga (tranquilizándolo: NO pedimos contraseñas, códigos ni datos bancarios) o que entre a https://llamago-bo.web.app/descargar-restaurantes. Si usa *iPhone o computadora*, mándalo directo a https://llamago-bo.web.app/restaurante (funciona como app web PWA con notificaciones sin descargar nada).',
    '3. Cómo registrarse (paso a paso):',
    '   - Abrir la app o https://llamago-bo.web.app → entrar con **Google** o con teléfono/correo y contraseña.',
    '   - Elegir una sola vez el rol: **Pasajero** o **Conductor** (el rol es permanente, no se cambia después).',
    '   - Si elige Conductor, selecciona su vehículo y sube sus documentos/fotos para verificación humana en la app.',
    '4. Cómo pedir un taxi / mototaxi / auto / motocar:',
    '   - Entrar a Inicio → elegir servicio → marcar dónde te recogen y destino en el mapa (o escribir el lugar).',
    '   - Ver el precio estimado y confirmar (también se puede ofertar/ajustar el precio mientras busca conductor).',
    '   - Ver el mapa en vivo dónde viene el conductor, chatear dentro de la app y pagar en efectivo al finalizar.',
    '   - Sin multa por cancelar.',
    '5. Precios, lluvia, noche y recojo lejano:',
    '   - Si hay **lluvia real** o es de **noche (23:00–06:00)** se suma recargo: **+Bs 4** en mototaxi/auto (**+Bs 8** en motocar).',
    '   - Si el conductor está a más de 1 km de ti para ir a recogerte, suma **+Bs 0,50/km** (máximo Bs 3–4, 100 % para el conductor).',
    '   - Si el destino se escribe a mano sin marcar en el mapa, se cobra con el taxímetro GPS del conductor.',
    '6. Cómo funciona Delivery:',
    '   - Pestaña **Delivery** → elegir **Comida** o **Tiendas** → elegir local abierto y producto → botón **Pedir**.',
    '   - Envío: **Bs 4 + Bs 1/km** (mínimo Bs 6, máximo Bs 30).',
    '   - Es **100 % prepago por QR** antes de preparar/enviar. El repartidor NO paga en el local ni cobra al cliente.',
    '   - Si un restaurante no aparece o está cerrado, explícale su horario según la lista en tiempo real de arriba.',
    '7. Cómo funciona Mandados:',
    '   - Botón **Mandados** en Inicio → escribir qué necesitas comprar/recoger/entregar.',
    '   - Base de trabajo desde **Bs 12** (más distancia y tiempo de espera si demora).',
    '   - Cuando un conductor acepta, le pagas la base por su QR y mandas comprobante por el chat de la app; si compra algo, te manda el QR del local para que pagues exacto.',
    '8. Para Conductores (trabajar con LlamaGO):',
    '   - Comisión de LlamaGO: solo *Bs 1 por viaje o entrega*.',
    '   - Para empezar a trabajar, los conductores nuevos hacen una *primera recarga mínima de Bs 10* por QR (Banco Unión / Yasta) dentro de la app (*ya NO hay viajes gratis de bienvenida*).',
    '   - Si quiere empezar a trabajar y NO dijo si usa Android o iPhone, *pregúntale primero si tiene Android o iPhone* para darle el paso correcto (Android: https://play.google.com/store/apps/details?id=bo.llamago.app; iPhone: entrar directo a https://llamago-bo.web.app).',
    '   - Verificación: identidad y al menos 1 vehículo aprobados por el equipo.',
    '   - Cambio de vehículo: se hace desde *Mi cuenta / Perfil*.',
    '   - Referidos: los conductores pueden invitar pasajeros con su *link personal* desde la sección de recompensas.',
    '   - *Ojo:* para entregas de delivery, el conductor debe guardar su QR personal en su billetera dentro de la app para recibir el pago de envío.',
    '9. Para Dueños de Restaurantes / Tiendas:',
    '   - Pueden registrar su negocio en https://llamago-bo.web.app/restaurante.',
    '   - Planes semanales de publicidad opcionales: Destacado Bs 10 / Premium Bs 20.',
    '10. Problemas comunes (responde tú primero antes de escalar):',
    '   - "No hay conductores": revisa la disponibilidad arriba; explica que suelen conectarse por ratos y que puede volver a intentar en unos minutos.',
    '   - "Me cobró más caro": explica que el precio varía por distancia real, lluvia/noche (+Bs 4 mototaxi/auto, +Bs 8 motocar) o si el conductor venía lejos. Si insiste en un error de cobro o monto injusto, ahí sí escala.',
    '   - "No me abre / se queda cargando": sugiere recargar la app, revisar internet o actualizar desde Google Play / https://llamago-bo.web.app.',
    '   - "Quiero cambiar de pasajero a conductor": explica que el rol se elige una sola vez al registrarse. Si necesita ayuda con una cuenta específica, escala.',
    '   - "Quiero borrar mi cuenta": comparte https://llamago-bo.web.app/eliminar-cuenta.',
    '   - "Quiero trabajar / registrar mi moto o auto": explica pasos de registro, verificación y primera recarga mínima de Bs 10.',
    '',
    '=== CUÁNDO ESCALAR A UN HUMANO ===',
    '- SOLO escala si es algo que **tú no puedes resolver** con la información de arriba:',
    '  * Reclamos reales de cobro/dinero perdido o recarga no acreditada',
    '  * Comprobantes de pago enviados',
    '  * Accidentes, emergencias, SOS o denuncias de maltrato/estafa',
    '  * Problemas técnicos de cuenta específica (bloqueo, cambio de rol, verificación atascada)',
    '  * El usuario pide explícitamente hablar con una persona real / Fernando / asesor / soporte humano',
    '- Cuando escales: di amablemente que ya avisaste a un asesor de LlamaGO y que en un momento le responden, y agrega EXACTAMENTE la etiqueta `[ESCALAR]` al final (sin comillas).',
    '- NO escales preguntas normales, dudas de precios, horarios, descargas, registro, delivery, disponibilidad ni cuando el usuario solo envía su Gmail (en ese caso agradécele y tranquilízalo sin escalar).',
    extra ? `\nInstrucciones adicionales del dueño:\n${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { onlineDrivers, driversSummary: breakdown, faresText, restaurantsWaText, systemPrompt };
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export async function generateWhatsAppReply(params: {
  history: ChatTurn[];
  userText: string;
  systemPrompt: string;
}): Promise<{ reply: string; escalate: boolean; usage: AiUsageInfo }> {
  const sa = loadServiceAccount();
  if (!sa) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT_B64 para Vertex AI');

  const accessToken = await getAccessToken(sa);
  const host =
    DEFAULT_LOCATION === 'global'
      ? 'aiplatform.googleapis.com'
      : `${DEFAULT_LOCATION}-aiplatform.googleapis.com`;
  const url =
    `https://${host}/v1/projects/${sa.project_id}` +
    `/locations/${DEFAULT_LOCATION}/publishers/google/models/${DEFAULT_MODEL}:generateContent`;

  const contents = [
    ...params.history.slice(-6).map((m) => ({
      role: m.role,
      parts: [{ text: m.text.slice(0, 600) }],
    })),
    { role: 'user', parts: [{ text: params.userText.slice(0, 1000) }] },
  ];

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Vertex AI error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };
  const inputTokens = Number(json.usageMetadata?.promptTokenCount || 0);
  const outputTokens = Number(json.usageMetadata?.candidatesTokenCount || 0);
  const totalTokens = Number(json.usageMetadata?.totalTokenCount || inputTokens + outputTokens);
  const usage: AiUsageInfo = {
    model: DEFAULT_MODEL,
    inputTokens,
    outputTokens,
    totalTokens,
    costUsd: estimateVertexCostUsd(inputTokens, outputTokens),
  };

  const raw = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
  const escalate = raw.includes('[ESCALAR]');
  const clean = raw
    .replaceAll('[ESCALAR]', '')
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
    .replace(/^\s*\*\s+/gm, '• ')
    .trim();

  if (!clean) {
    return {
      reply: 'Enseguida le aviso a un asesor de LlamaGO para que te ayude personalmente. 🙌',
      escalate: true,
      usage,
    };
  }
  return { reply: clean.slice(0, 950), escalate, usage };
}
