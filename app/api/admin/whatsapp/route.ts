import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getAdminSession } from '@/lib/adminAuth';
import {
  boliviaDayKey,
  GEMINI_INPUT_USD_PER_M,
  GEMINI_OUTPUT_USD_PER_M,
  WHATSAPP_AI_MODEL,
} from '@/lib/whatsappAi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GRAPH_VERSION = 'v21.0';
const FREE_WINDOW_MS = 24 * 60 * 60 * 1000;
const HUMAN_PAUSE_MS = 2 * 60 * 60 * 1000;

export interface WhatsAppHistoryItem {
  role: 'user' | 'model';
  text: string;
  fromAdmin?: boolean;
  atMs?: number;
}

export interface WhatsAppChatSummary {
  phone: string;
  name: string;
  lastUserAtMs: number;
  humanPauseUntilMs: number;
  pendingGmail: string;
  windowOpen: boolean;
  windowRemainingMs: number;
  aiPaused: boolean;
  needsHumanSinceMs: number;
  lastAdminAtMs: number;
  history: WhatsAppHistoryItem[];
}

export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const isAdmin = session.role === 'ADMIN';
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const now = Date.now();
  const dayKey = boliviaDayKey(now);
  const usageRef = db.collection('system_config').doc('whatsapp_ai_usage');
  const [snap, totalSnap, daySnap, logsSnap] = await Promise.all([
    db
      .collection('whatsapp_chats')
      .orderBy('lastUserAtMs', 'desc')
      .limit(50)
      .get()
      .catch(async () => db.collection('whatsapp_chats').limit(50).get()),
    usageRef.get().catch(() => null),
    usageRef.collection('daily').doc(dayKey).get().catch(() => null),
    usageRef
      .collection('logs')
      .orderBy('atMs', 'desc')
      .limit(20)
      .get()
      .catch(() => null),
  ]);

  const toBucket = (d: FirebaseFirestore.DocumentData | undefined) => ({
    requests: Number(d?.requests || 0),
    zeroTokenReplies: Number(d?.zeroTokenReplies || 0),
    inputTokens: Number(d?.inputTokens || 0),
    outputTokens: Number(d?.outputTokens || 0),
    totalTokens: Number(d?.totalTokens || 0),
    costUsd: Number(d?.costUsd || 0),
  });

  const aiStats = {
    model: String(totalSnap?.data()?.model || WHATSAPP_AI_MODEL),
    dayKey,
    pricingLabel: `$${GEMINI_INPUT_USD_PER_M.toFixed(2)}/1M entrada · $${GEMINI_OUTPUT_USD_PER_M.toFixed(2)}/1M salida`,
    today: toBucket(daySnap?.data()),
    total: toBucket(totalSnap?.data()),
    recent: (logsSnap?.docs || []).map((doc) => {
      const x = doc.data() || {};
      return {
        id: doc.id,
        atMs: Number(x.atMs || 0),
        phone: String(x.phone || ''),
        model: String(x.model || WHATSAPP_AI_MODEL),
        inputTokens: Number(x.inputTokens || 0),
        outputTokens: Number(x.outputTokens || 0),
        totalTokens: Number(x.totalTokens || 0),
        costUsd: Number(x.costUsd || 0),
        preview: String(x.preview || ''),
      };
    }),
  };

  const chats: WhatsAppChatSummary[] = snap.docs
    .map((d) => {
      const data = d.data() || {};
      const lastUserAtMs = Number(data.lastUserAtMs || 0);
      const humanPauseUntilMs = Number(data.humanPauseUntilMs || 0);
      const needsHumanSinceMs = Number(data.needsHumanSinceMs || 0);
      const lastAdminAtMs = Number(data.lastAdminAtMs || 0);
      const remaining = Math.max(0, lastUserAtMs + FREE_WINDOW_MS - now);
      const rawHist = Array.isArray(data.history) ? data.history : [];
      const history: WhatsAppHistoryItem[] = rawHist
        .filter((h: any) => (h?.role === 'user' || h?.role === 'model') && typeof h?.text === 'string')
        .map((h: any) => ({
          role: h.role as 'user' | 'model',
          text: String(h.text),
          ...(h.fromAdmin ? { fromAdmin: true } : {}),
          ...(Number(h.atMs) > 0 ? { atMs: Number(h.atMs) } : {}),
        }));
      return {
        phone: d.id,
        name: String(data.name || 'Cliente'),
        lastUserAtMs,
        humanPauseUntilMs,
        pendingGmail: String(data.pendingGmail || ''),
        windowOpen: remaining > 0,
        windowRemainingMs: remaining,
        aiPaused: humanPauseUntilMs > now,
        needsHumanSinceMs,
        lastAdminAtMs,
        history,
      };
    })
    .sort((a, b) => b.lastUserAtMs - a.lastUserAtMs);

  return NextResponse.json({
    ok: true,
    role: session.role,
    chats,
    aiStats: isAdmin ? aiStats : null,
    now,
  });
}

export async function POST(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const phone = String(body?.phone || '').replace(/[^\d]/g, '');
  const action = String(body?.action || '');
  if (!phone) return NextResponse.json({ ok: false, error: 'Falta número' }, { status: 400 });

  const chatRef = db.collection('whatsapp_chats').doc(phone);
  const now = Date.now();

  if (action === 'resume_ai') {
    await chatRef.set(
      { humanPauseUntilMs: FieldValue.delete(), needsHumanSinceMs: FieldValue.delete(), urgentReminderCount: 0 },
      { merge: true },
    );
    return NextResponse.json({ ok: true, aiPaused: false });
  }

  if (action === 'pause_ai') {
    const until = now + HUMAN_PAUSE_MS;
    await chatRef.set({ humanPauseUntilMs: until }, { merge: true });
    return NextResponse.json({ ok: true, aiPaused: true, humanPauseUntilMs: until });
  }

  if (action === 'send') {
    const text = String(body?.text || '').trim().slice(0, 1000);
    if (!text) return NextResponse.json({ ok: false, error: 'Escribe un mensaje' }, { status: 400 });

    const token = process.env.WHATSAPP_TOKEN || '';
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
    if (!token || !phoneId) {
      return NextResponse.json({ ok: false, error: 'Falta configurar WHATSAPP_TOKEN en el servidor' }, { status: 503 });
    }

    const snap = await chatRef.get();
    const data = snap.data() || {};
    const lastUserAtMs = Number(data.lastUserAtMs || 0);
    if (!lastUserAtMs || now - lastUserAtMs >= FREE_WINDOW_MS) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Pasaron más de 24 h desde el último mensaje del cliente. Por seguridad no se envía para evitar cobros de Meta.',
        },
        { status: 409 },
      );
    }

    const waRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'text',
        text: { body: text },
      }),
    });

    if (!waRes.ok) {
      const errText = await waRes.text().catch(() => '');
      return NextResponse.json(
        { ok: false, error: `Meta rechazó el envío (${waRes.status}): ${errText.slice(0, 180)}` },
        { status: 502 },
      );
    }

    const rawHist = Array.isArray(data.history) ? data.history : [];
    const nextHist = [...rawHist, { role: 'model', text, fromAdmin: true, atMs: now }].slice(-24);
    const pauseUntil = now + HUMAN_PAUSE_MS;

    await chatRef.set(
      {
        history: nextHist,
        humanPauseUntilMs: pauseUntil,
        lastAdminAtMs: now,
        lastAdminUser: session.user,
        needsHumanSinceMs: FieldValue.delete(),
        urgentReminderCount: 0,
      },
      { merge: true },
    );

    return NextResponse.json({ ok: true, humanPauseUntilMs: pauseUntil, sentAtMs: now });
  }

  return NextResponse.json({ ok: false, error: 'Acción no válida' }, { status: 400 });
}
