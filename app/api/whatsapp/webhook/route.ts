import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { notifyAdmin } from '@/lib/safety';
import { sendTeamPushAlert } from '@/lib/adminPush';
import {
  buildLlamaGoContext,
  generateWhatsAppReply,
  recordAiUsage,
  recordZeroTokenReply,
  type ChatTurn,
} from '@/lib/whatsappAi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WHATSAPP_VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || '';
const WHATSAPP_APP_SECRET = process.env.WHATSAPP_APP_SECRET || '';
const GRAPH_VERSION = 'v21.0';

const HUMAN_PAUSE_MS = 2 * 60 * 60 * 1000; // 2 h en silencio si se escaló a asesor humano

/** Verificación inicial del webhook exigida por Meta Developers. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get('hub.mode');
  const token = sp.get('hub.verify_token');
  const challenge = sp.get('hub.challenge');
  if (mode === 'subscribe' && WHATSAPP_VERIFY_TOKEN && token === WHATSAPP_VERIFY_TOKEN && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: false, error: 'Verificación inválida' }, { status: 403 });
}

function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  if (!WHATSAPP_APP_SECRET) return true; // opcional hasta configurar WHATSAPP_APP_SECRET en Secret Manager
  if (!header || !header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', WHATSAPP_APP_SECRET).update(rawBody).digest('hex');
  const provided = header.slice(7).trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function sendWhatsAppPayload(to: string, payload: Record<string, unknown>): Promise<boolean> {
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.warn('[whatsapp] Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID');
    return false;
  }
  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        ...payload,
      }),
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[whatsapp] Error enviando mensaje:', res.status, errText.slice(0, 200));
    return false;
  }
  return true;
}

async function sendWhatsAppText(to: string, body: string): Promise<boolean> {
  return sendWhatsAppPayload(to, {
    type: 'text',
    text: { body: body.slice(0, 1000) },
  });
}

/** Menú principal interactivo (0 tokens de IA). */
async function sendMainMenu(to: string): Promise<boolean> {
  return sendWhatsAppPayload(to, {
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: 'LlamaGO · Bolivia' },
      body: {
        text: '¡Hola! 👋 Soy el asistente de *LlamaGO*.\nElige una opción abajo o escríbeme tu pregunta directo:',
      },
      footer: { text: 'Rápido, seguro y 24/7' },
      action: {
        button: 'Ver opciones',
        sections: [
          {
            title: '¿En qué te ayudamos?',
            rows: [
              { id: 'opt_taxi', title: '🚖 Taxi disponible', description: 'Conductores en vivo y tarifas' },
              { id: 'opt_delivery', title: '🍔 Restaurantes abiertos', description: 'Qué locales atienden ahora' },
              { id: 'opt_mandado', title: '🛍️ Hacer un mandado', description: 'Compras y encargos (desde Bs 12)' },
              { id: 'opt_download', title: '📲 Descargar la app', description: 'Android (Play Store) o iPhone' },
              { id: 'opt_driver', title: '🛵 Ser conductor', description: 'Requisitos y cómo empezar' },
              { id: 'opt_restaurant', title: '🏪 Registrar mi negocio', description: 'Link directo, sin descargar app' },
              { id: 'opt_human', title: '🙋 Hablar con asesor', description: 'Te contacta alguien del equipo' },
            ],
          },
        ],
      },
    },
  });
}

/** Selector rápido Android vs iPhone (0 tokens de IA). */
async function sendDeviceSelector(to: string, kind: 'user' | 'driver'): Promise<boolean> {
  const isDriver = kind === 'driver';
  const bodyText = isDriver
    ? '¡Buenísimo que quieras trabajar con *LlamaGO*! 🛵\n• Comisión: solo *Bs 1* por viaje/entrega.\n• Para empezar: primera recarga mínima de *Bs 10* por QR dentro de la app.\n\nPara darte el enlace correcto, ¿qué celular usás?'
    : 'Para indicarte cómo entrar sin vueltas, ¿qué celular usás?';
  return sendWhatsAppPayload(to, {
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: bodyText },
      action: {
        buttons: [
          { type: 'reply', reply: { id: isDriver ? 'drv_android' : 'dl_android', title: '🤖 Android' } },
          { type: 'reply', reply: { id: isDriver ? 'drv_iphone' : 'dl_iphone', title: '🍎 iPhone' } },
        ],
      },
    },
  });
}

const ANDROID_GMAIL_MSG =
  'En *Android* descarga *LlamaGO* gratis directo desde *Google Play Store*:\n' +
  '👉 https://play.google.com/store/apps/details?id=bo.llamago.app\n\n' +
  'Si todavía no te aparece disponible para instalar, escríbenos *"Soporte"* y te ayudamos en minutos. 🙌';

const IPHONE_WEB_MSG =
  'En *iPhone* no necesitas descargar nada de Play Store. 🍎\n\n' +
  'Entra directo aquí desde Safari:\n' +
  '👉 https://llamago-bo.web.app\n\n' +
  'Regístrate o inicia sesión y ya puedes pedir taxi, delivery o mandados al instante. _(También puedes darle "Compartir → Agregar a inicio" para tenerla como app.)_';

const RESTAURANT_REGISTER_MSG =
  '¡Qué genial que quieras sumar tu *restaurante, tienda o emprendimiento* a *LlamaGO*! 🏪\n\n' +
  '• *Si tienes Android:* la app *LlamaGO Restaurantes* está en acceso anticipado en Google Play. Pásanos *únicamente tu correo Gmail* aquí (NO pedimos contraseñas ni datos bancarios) o entra a:\n' +
  '  👉 https://llamago-bo.web.app/descargar-restaurantes\n\n' +
  '• *Si tienes iPhone o computadora:* entra directo aquí sin descargar nada:\n' +
  '  👉 https://llamago-bo.web.app/restaurante';

const MENU_RESET_MS = 12 * 60 * 60 * 1000; // Si pasaron >12 h, el primer mensaje vuelve a mostrar el menú (0 tokens)
const GREETING_RE =
  /^(hola+|ola+|buenas?|buen\s*dia|buenos\s*dias|buenas\s*tardes|buenas\s*noches|hey+|saludos?|que\s*tal|menu|opciones|inicio|ayuda|info|informacion)(\b|$)/;
const GMAIL_ONLY_RE = /^[\s,;:]*([a-zA-Z0-9._%+-]+@gmail\.com)[\s.!]*$/i;

const MANDADO_MSG =
  'Con *Mandados* puedes pedir que un conductor compre o recoja algo por toda la ciudad (farmacia, mercado, llaves, paquetes, etc.). 🛍️\n\n' +
  '• Base de trabajo: desde *Bs 12* (+ distancia y espera si demora).\n' +
  '• Se paga la base por QR al conductor y si compra algo te manda el QR del local.\n\n' +
  'Para pedirlo, elige tu celular:';

const ESCALATE_KEYWORDS =
  /(comprobante|recarga no|no me llego|me cobraron|reclamo|estafa|accidente|sos|ayuda urgente|asesor|persona real|humano)/i;

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!verifyMetaSignature(rawBody, req.headers.get('x-hub-signature-256'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const value = payload?.entry?.[0]?.changes?.[0]?.value;
  const msg = value?.messages?.[0];
  if (!msg) return NextResponse.json({ ok: true, ignored: true });

  const from = String(msg.from || '').replace(/[^\d]/g, '');
  const msgId = String(msg.id || '');
  const msgType = String(msg.type || '');
  const profileName = String(value?.contacts?.[0]?.profile?.name || 'Cliente');
  if (!from || !msgId) return NextResponse.json({ ok: true, ignored: true });

  const db = getAdminDb();
  const chatRef = db ? db.collection('whatsapp_chats').doc(from) : null;
  const now = Date.now();

  let history: ChatTurn[] = [];
  let prevLastUserAtMs = 0;
  let prevLastMenuAtMs = 0;
  if (chatRef) {
    const snap = await chatRef.get();
    const data = snap.data() || {};
    // Evitar responder dos veces cuando Meta reintenta el mismo webhook
    if (data.lastMsgId === msgId) {
      return NextResponse.json({ ok: true, deduped: true });
    }
    prevLastUserAtMs = Number(data.lastUserAtMs || 0);
    prevLastMenuAtMs = Number(data.lastMenuAtMs || 0);
    // Si ya se derivó a un asesor humano recientemente, no interrumpir con la IA
    if (Number(data.humanPauseUntilMs || 0) > now) {
      await chatRef.set(
        { lastMsgId: msgId, lastUserAtMs: now, name: profileName },
        { merge: true },
      );
      return NextResponse.json({ ok: true, humanMode: true });
    }
    if (Array.isArray(data.history)) {
      history = data.history
        .filter((h: any) => (h?.role === 'user' || h?.role === 'model') && typeof h?.text === 'string')
        .slice(-6);
    }
  }

  // Botones / listas interactivas (0 tokens de IA)
  if (msgType === 'interactive') {
    const replyId = String(
      msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id || '',
    );
    const saveHistory = async (label: string, botText: string, pauseHuman = false) => {
      void recordZeroTokenReply();
      if (!chatRef) return;
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          ...(pauseHuman ? { humanPauseUntilMs: now + HUMAN_PAUSE_MS, needsHumanSinceMs: now, urgentReminderCount: 0 } : {}),
          history: [
            ...history,
            { role: 'user', text: label, atMs: now },
            { role: 'model', text: botText, atMs: now },
          ].slice(-20),
        },
        { merge: true },
      );
    };

    if (replyId === 'opt_download') {
      await sendDeviceSelector(from, 'user');
      await saveHistory('[Opción: Descargar la app]', '¿Qué celular usás: Android o iPhone?');
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'opt_mandado') {
      await sendWhatsAppPayload(from, {
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: MANDADO_MSG },
          action: {
            buttons: [
              { type: 'reply', reply: { id: 'dl_android', title: '🤖 Android' } },
              { type: 'reply', reply: { id: 'dl_iphone', title: '🍎 iPhone' } },
            ],
          },
        },
      });
      await saveHistory('[Opción: Hacer un mandado]', MANDADO_MSG);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'opt_driver') {
      await sendDeviceSelector(from, 'driver');
      await saveHistory('[Opción: Ser conductor]', 'Requisitos conductor + ¿Android o iPhone?');
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'dl_android' || replyId === 'drv_android') {
      const prefix = replyId === 'drv_android' ? 'Perfecto para trabajar en *Android*. ' : '';
      const txt = prefix + ANDROID_GMAIL_MSG;
      await sendWhatsAppText(from, txt);
      await saveHistory(`[${replyId}]`, txt);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'dl_iphone' || replyId === 'drv_iphone') {
      const prefix = replyId === 'drv_iphone' ? 'Perfecto para trabajar desde *iPhone*. ' : '';
      const txt = prefix + IPHONE_WEB_MSG;
      await sendWhatsAppText(from, txt);
      await saveHistory(`[${replyId}]`, txt);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'opt_restaurant') {
      await sendWhatsAppText(from, RESTAURANT_REGISTER_MSG);
      await saveHistory('[Opción: Registrar restaurante]', RESTAURANT_REGISTER_MSG);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'opt_human') {
      const txt = 'Entendido 🙌 Ya le avisé a una persona del equipo *LlamaGO* para ayudarte en breve.';
      await sendWhatsAppText(from, txt);
      await notifyAdmin(
        `🙋 WhatsApp pide asesor humano (menú)\nDe: ${profileName} (+${from})\nChat: https://wa.me/${from}`,
      );
      void sendTeamPushAlert({
        title: `🙋 Asesor pedido · ${profileName}`,
        body: `El cliente +${from} tocó "Hablar con asesor" en WhatsApp.`,
        phone: from,
        kind: 'human_escalation',
      });
      await saveHistory('[Opción: Hablar con asesor]', txt, true);
      return NextResponse.json({ ok: true, escalated: true });
    }
    if (replyId === 'opt_taxi') {
      const { onlineDrivers, driversSummary, faresText } = await buildLlamaGoContext();
      const avail =
        onlineDrivers > 0
          ? `¡Sí! Ahora mismo hay *${onlineDrivers} ${onlineDrivers === 1 ? 'conductor conectado' : 'conductores conectados'}*${driversSummary ? ` (${driversSummary})` : ''}.`
          : 'Por el momento no hay conductores conectados en el mapa, pero suelen conectarse durante el día.';
      const txt =
        `${avail}\n\n` +
        `💰 *Tarifas Riberalta:*\n${faresText}\n\n` +
        'Los viajes se piden directo en la app. ¿Qué celular usás?';
      await sendWhatsAppPayload(from, {
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: txt },
          action: {
            buttons: [
              { type: 'reply', reply: { id: 'dl_android', title: '🤖 Android' } },
              { type: 'reply', reply: { id: 'dl_iphone', title: '🍎 iPhone' } },
            ],
          },
        },
      });
      await saveHistory('[Opción: Taxi disponible]', txt);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    if (replyId === 'opt_delivery') {
      const { restaurantsWaText } = await buildLlamaGoContext();
      await sendWhatsAppText(from, restaurantsWaText);
      await saveHistory('[Opción: Restaurantes abiertos]', restaurantsWaText);
      return NextResponse.json({ ok: true, interactive: replyId });
    }
    await sendMainMenu(from);
    return NextResponse.json({ ok: true, interactive: 'menu' });
  }

  // Mensajes no-texto (fotos/comprobantes/audios/ubicación): derivar a persona real
  if (msgType !== 'text') {
    const reply =
      'Recibí tu archivo 👍 Enseguida le aviso a un asesor de *LlamaGO* para revisarlo personalmente.';
    await sendWhatsAppText(from, reply);
    await notifyAdmin(
      `📩 WhatsApp (${msgType}) requiere revisión\nDe: ${profileName} (+${from})\nChat: https://wa.me/${from}`,
    );
    if (chatRef) {
      await chatRef.set(
        { lastMsgId: msgId, lastUserAtMs: now, name: profileName, humanPauseUntilMs: now + HUMAN_PAUSE_MS },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, escalated: true });
  }

  const userText = String(msg.text?.body || '').trim();
  if (!userText) return NextResponse.json({ ok: true, ignored: true });

  const normalized = userText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s?!]/gu, '')
    .trim();

  // Primer mensaje (o >12 h sin hablar) O cualquier saludo ("hola", "hola bro", "buenas", etc.) → SIEMPRE menú interactivo (0 tokens de IA)
  const isNewSession = !prevLastUserAtMs || now - prevLastUserAtMs > MENU_RESET_MS || !prevLastMenuAtMs;
  const isGreeting = normalized.length <= 40 && GREETING_RE.test(normalized) && !normalized.includes('?');
  if ((isNewSession && !GMAIL_ONLY_RE.test(userText) && !ESCALATE_KEYWORDS.test(userText)) || isGreeting) {
    await sendMainMenu(from);
    void recordZeroTokenReply();
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          lastMenuAtMs: now,
          name: profileName,
          history: [
            ...history,
            { role: 'user', text: userText, atMs: now },
            { role: 'model', text: '[Menú principal interactivo enviado]', atMs: now },
          ].slice(-20),
        },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, menu: true });
  }

  // Si solo manda su Gmail para descarga en Play Store → avisar por Telegram SIN pausar la IA
  const gmailMatch = userText.match(GMAIL_ONLY_RE);
  if (gmailMatch) {
    const gmail = gmailMatch[1].toLowerCase();
    const reply =
      `¡Listo! Recibimos tu correo *${gmail}* ✅\n` +
      'En breve te agregamos a la prueba cerrada de *Google Play* para que puedas descargar *LlamaGO*.\n\n' +
      '🔒 Recuerda que no te pedimos contraseñas ni datos bancarios. ¿Tienes alguna otra pregunta mientras tanto?';
    await sendWhatsAppText(from, reply);
    await notifyAdmin(
      `📧 Nuevo Gmail para Play Store (acceso anticipado)\nDe: ${profileName} (+${from})\nGmail: ${gmail}\nChat: https://wa.me/${from}`,
    );
    void sendTeamPushAlert({
      title: `📧 Nuevo Gmail Play Store · ${profileName}`,
      body: `${gmail} listo para agregar a la cola de Play Console.`,
      phone: from,
      kind: 'play_gmail',
    });
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          pendingGmail: gmail,
          history: [...history, { role: 'user', text: userText }, { role: 'model', text: reply }].slice(-8),
        },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, gmailCaptured: true });
  }

  // Si contiene palabras críticas de reclamo/dinero/asesor humano → escalar directo
  if (ESCALATE_KEYWORDS.test(userText)) {
    const reply =
      'Entendido 🙌 Ya le pasé tu mensaje a una persona del equipo *LlamaGO* para ayudarte lo antes posible.';
    await sendWhatsAppText(from, reply);
    await notifyAdmin(
      `🙋 WhatsApp pide asesor humano\nDe: ${profileName} (+${from})\nMensaje: ${userText.slice(0, 500)}\nChat: https://wa.me/${from}`,
    );
    void sendTeamPushAlert({
      title: `🙋 Asesor humano · ${profileName}`,
      body: userText.slice(0, 160),
      phone: from,
      kind: 'human_escalation',
    });
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          humanPauseUntilMs: now + HUMAN_PAUSE_MS,
          needsHumanSinceMs: now,
          urgentReminderCount: 0,
          history: [...history, { role: 'user', text: userText }, { role: 'model', text: reply }].slice(-8),
        },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, escalated: true });
  }

  try {
    const { systemPrompt } = await buildLlamaGoContext();
    const ai = await generateWhatsAppReply({ history, userText, systemPrompt });
    const reply = ai.reply;
    const escalate = ai.escalate;
    void recordAiUsage({ phone: from, usage: ai.usage, userText });

    await sendWhatsAppText(from, reply);
    if (escalate) {
      await notifyAdmin(
        `🤖→🙋 WhatsApp derivado por la IA\nDe: ${profileName} (+${from})\nMensaje: ${userText.slice(0, 500)}\nRespuesta IA: ${reply.slice(0, 300)}\nChat: https://wa.me/${from}`,
      );
      void sendTeamPushAlert({
        title: `🤖→🙋 IA derivó a ${profileName}`,
        body: userText.slice(0, 160),
        phone: from,
        kind: 'human_escalation',
      });
    }
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          ...(escalate ? { humanPauseUntilMs: now + HUMAN_PAUSE_MS, needsHumanSinceMs: now, urgentReminderCount: 0 } : {}),
          history: [...history, { role: 'user', text: userText }, { role: 'model', text: reply }].slice(-8),
        },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, escalated: escalate });
  } catch (err) {
    console.error('[whatsapp] Error procesando mensaje:', err);
    await notifyAdmin(
      `⚠️ Error IA WhatsApp\nDe: ${profileName} (+${from})\nMensaje: ${userText.slice(0, 300)}\nChat: https://wa.me/${from}`,
    );
    return NextResponse.json({ ok: true, error: true });
  }
}
