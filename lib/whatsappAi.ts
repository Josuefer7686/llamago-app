import 'server-only';
import crypto from 'node:crypto';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { DEFAULT_FARES, mergeFares } from '@/lib/fares';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const DEFAULT_MODEL = process.env.VERTEX_MODEL || 'gemini-3-flash-preview';
const DEFAULT_LOCATION = process.env.VERTEX_LOCATION || 'global';

let cachedToken: { token: string; expMs: number } | null = null;
let cachedSystemExtra: { text: string; at: number } | null = null;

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

export async function buildLlamaGoContext(): Promise<{
  onlineDrivers: number;
  systemPrompt: string;
}> {
  let onlineDrivers = 0;
  let faresText =
    `Mototaxi: Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.start} + Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.MOTOTAXI.min}). ` +
    `Taxi Auto: Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.start} + Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.TAXI_AUTO.min}). ` +
    `Motocar: Bs ${DEFAULT_FARES.tariffs.MOTOCAR.start} + Bs ${DEFAULT_FARES.tariffs.MOTOCAR.perKm}/km (mínimo Bs ${DEFAULT_FARES.tariffs.MOTOCAR.min}).`;

  try {
    const db = getAdminDb();
    if (db) {
      const now = Date.now();
      const [driversSnap, faresDoc] = await Promise.all([
        db.collection('online_drivers').select('lastActive', 'connectedAtMs').get(),
        db.collection('system_config').doc('fares').get(),
      ]);
      driversSnap.forEach((d) => {
        const x = d.data();
        const lastMs =
          typeof x.lastActive?.toMillis === 'function'
            ? x.lastActive.toMillis()
            : (Number(x.connectedAtMs) || 0);
        if (lastMs > 0 && now - lastMs <= 3 * 60 * 1000) onlineDrivers++;
      });
      if (faresDoc.exists) {
        const cfg = mergeFares(faresDoc.data(), 'RIBERALTA');
        faresText =
          `Mototaxi: Bs ${cfg.tariffs.MOTOTAXI.start} + Bs ${cfg.tariffs.MOTOTAXI.perKm}/km (mínimo Bs ${cfg.tariffs.MOTOTAXI.min}). ` +
          `Taxi Auto: Bs ${cfg.tariffs.TAXI_AUTO.start} + Bs ${cfg.tariffs.TAXI_AUTO.perKm}/km (mínimo Bs ${cfg.tariffs.TAXI_AUTO.min}). ` +
          `Motocar: Bs ${cfg.tariffs.MOTOCAR.start} + Bs ${cfg.tariffs.MOTOCAR.perKm}/km (mínimo Bs ${cfg.tariffs.MOTOCAR.min}). ` +
          `Remolcada: Bs ${cfg.remolcada} fija.`;
      }
    }
  } catch {
    // Continúa con valores por defecto
  }

  const extra = await readExtraInstructions();
  const availability =
    onlineDrivers > 0
      ? `Ahora mismo hay ${onlineDrivers} ${onlineDrivers === 1 ? 'conductor conectado' : 'conductores conectados'} en la app.`
      : 'Ahora mismo no hay conductores conectados en el mapa, pero pueden conectarse en cualquier momento.';

  const systemPrompt = [
    'Eres el asistente oficial de atención al cliente de **LlamaGO** en WhatsApp (Riberalta, Bolivia).',
    'Responde siempre en español natural, amable, claro y **muy breve** (máximo 2–4 líneas, como un chat real de WhatsApp).',
    'Datos reales de LlamaGO (no inventes nada fuera de esto):',
    '- Qué es LlamaGO: app de taxis (mototaxi, taxi auto, motocar, remolcada), delivery (comida y tiendas) y mandados (compras y encargos) en Riberalta (y soporte en Santa Cruz).',
    '- Cómo pedir un taxi, delivery o mandado: se pide **directo desde la aplicación**, no por WhatsApp.',
    `- Enlace web / app: https://llamago-bo.web.app`,
    `- Enlace Google Play (acceso anticipado / prueba cerrada): https://play.google.com/store/apps/details?id=bo.llamago.app (si alguien no puede entrar porque su correo aún no está agregado, dile que nos deje su Gmail para habilitarlo).`,
    `- Disponibilidad en tiempo real: ${availability}`,
    `- Tarifas actuales en Riberalta (por km de calle): ${faresText}`,
    '- Recargo: en lluvia real o noche (23:00–06:00) se suma Bs 4 en mototaxi/auto (Bs 8 en motocar). Si el conductor viene lejos (>1 km), suma hasta Bs 4 directo para el conductor.',
    '- Conductores nuevos: la comisión de LlamaGO es Bs 1 por viaje/entrega. Para empezar a trabajar deben hacer una primera recarga mínima de Bs 10 por QR dentro de la app (no hay viajes gratis de bienvenida).',
    '- Delivery: 100% prepago por QR; el repartidor no paga en el local ni cobra al cliente.',
    '- Mandados: compras/encargos por toda la ciudad, base desde Bs 12 (más distancia y espera si demora).',
    '- NUNCA menciones nombres viejos como "RiberGO". Solo usa "LlamaGO".',
    '- Si el usuario pregunta algo que NO sabes con certeza, hace un reclamo de cobro/dinero, manda comprobante, reporta un problema grave/SOS, o pide hablar con una persona real: responde amablemente que ya avisas a un asesor de LlamaGO y agrega EXACTAMENTE la etiqueta `[ESCALAR]` al final de tu respuesta (sin comillas).',
    extra ? `\nInstrucciones adicionales del dueño:\n${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { onlineDrivers, systemPrompt };
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export async function generateWhatsAppReply(params: {
  history: ChatTurn[];
  userText: string;
  systemPrompt: string;
}): Promise<{ reply: string; escalate: boolean }> {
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
        maxOutputTokens: 260,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Vertex AI error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
  const escalate = raw.includes('[ESCALAR]');
  const clean = raw.replaceAll('[ESCALAR]', '').trim();

  if (!clean) {
    return {
      reply: 'Enseguida le aviso a un asesor de LlamaGO para que te ayude personalmente. 🙌',
      escalate: true,
    };
  }
  return { reply: clean.slice(0, 950), escalate };
}
