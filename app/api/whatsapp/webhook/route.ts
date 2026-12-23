import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { notifyAdmin } from '@/lib/safety';
import { buildLlamaGoContext, generateWhatsAppReply, type ChatTurn } from '@/lib/whatsappAi';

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

async function sendWhatsAppText(to: string, body: string): Promise<boolean> {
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
        type: 'text',
        text: { body: body.slice(0, 1000) },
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

/** Respuestas rápidas de 0 tokens para saludos / preguntas típicas. */
function fastPathReply(text: string, onlineDrivers: number, driversSummary: string): string | null {
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|ola)[!.?\s]*$/.test(t)) {
    return (
      '¡Hola! 👋 Soy el asistente de *LlamaGO*.\n' +
      'Puedes pedir taxi, delivery o mandados directo en la app: https://llamago-bo.web.app\n' +
      '¿En qué te puedo ayudar?'
    );
  }
  if (/^(hay taxis?|estan atendiendo|atienden|hay conductores?|tiene taxi)[?.!\s]*$/.test(t)) {
    if (onlineDrivers > 0) {
      const detail = driversSummary ? ` (${driversSummary})` : '';
      return `¡Sí! Ahora mismo hay *${onlineDrivers} ${onlineDrivers === 1 ? 'conductor conectado' : 'conductores conectados'}*${detail} en la app. Pide tu viaje aquí: https://llamago-bo.web.app 🚖`;
    }
    return 'Por el momento no hay conductores conectados en el mapa, pero suelen conectarse durante el día. Puedes revisar aquí: https://llamago-bo.web.app';
  }
  if (/(descargar|link de la app|play store|instalar)/.test(t) && t.length <= 50) {
    return (
      'Descarga *LlamaGO* en Google Play (acceso anticipado): https://play.google.com/store/apps/details?id=bo.llamago.app\n' +
      'Si no te deja instalar, mándanos tu correo Gmail para agregarte o entra por https://llamago-bo.web.app 🙌'
    );
  }
  return null;
}

const ESCALATE_KEYWORDS =
  /(comprobante|recarga|no me llego|me cobraron|reclamo|estafa|accidente|sos|ayuda urgente|asesor|persona real|humano)/i;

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
  if (chatRef) {
    const snap = await chatRef.get();
    const data = snap.data() || {};
    // Evitar responder dos veces cuando Meta reintenta el mismo webhook
    if (data.lastMsgId === msgId) {
      return NextResponse.json({ ok: true, deduped: true });
    }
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

  // Si contiene palabras críticas de reclamo/dinero/asesor humano → escalar directo
  if (ESCALATE_KEYWORDS.test(userText)) {
    const reply =
      'Entendido 🙌 Ya le pasé tu mensaje a una persona del equipo *LlamaGO* para ayudarte lo antes posible.';
    await sendWhatsAppText(from, reply);
    await notifyAdmin(
      `🙋 WhatsApp pide asesor humano\nDe: ${profileName} (+${from})\nMensaje: ${userText.slice(0, 500)}\nChat: https://wa.me/${from}`,
    );
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          humanPauseUntilMs: now + HUMAN_PAUSE_MS,
          history: [...history, { role: 'user', text: userText }, { role: 'model', text: reply }].slice(-8),
        },
        { merge: true },
      );
    }
    return NextResponse.json({ ok: true, escalated: true });
  }

  try {
    const { onlineDrivers, driversSummary, systemPrompt } = await buildLlamaGoContext();
    let reply = fastPathReply(userText, onlineDrivers, driversSummary);
    let escalate = false;

    if (!reply) {
      const ai = await generateWhatsAppReply({ history, userText, systemPrompt });
      reply = ai.reply;
      escalate = ai.escalate;
    }

    await sendWhatsAppText(from, reply);
    if (escalate) {
      await notifyAdmin(
        `🤖→🙋 WhatsApp derivado por la IA\nDe: ${profileName} (+${from})\nMensaje: ${userText.slice(0, 500)}\nRespuesta IA: ${reply.slice(0, 300)}\nChat: https://wa.me/${from}`,
      );
    }
    if (chatRef) {
      await chatRef.set(
        {
          lastMsgId: msgId,
          lastUserAtMs: now,
          name: profileName,
          ...(escalate ? { humanPauseUntilMs: now + HUMAN_PAUSE_MS } : {}),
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
