import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { sendTeamPushAlert } from '@/lib/adminPush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REMINDER_INTERVAL_MS = 5 * 60 * 1000; // Cada 5 min sin responder
const MAX_URGENT_REMINDERS = 3; // Tope 3 avisos urgentes por escalamiento (5m, 10m, 15m)

function authorized(req: NextRequest): boolean {
  if (isAdminRequest(req)) return true;
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;
  const auth = req.headers.get('authorization') || '';
  const querySecret = req.nextUrl.searchParams.get('secret') || '';
  return auth === `Bearer ${secret}` || querySecret === secret;
}

/**
 * GET / POST /api/cron/whatsapp-reminders
 * Revisa chats de WhatsApp escalados a asesor humano que llevan ≥ 5 min sin respuesta.
 * Dispara notificación urgente tipo llamada (vibración y sonido largos) en la app Android.
 */
async function runReminders(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const now = Date.now();
  const snap = await db.collection('whatsapp_chats').where('humanPauseUntilMs', '>', now).get().catch(() => null);
  if (!snap || snap.empty) {
    return NextResponse.json({ ok: true, checked: 0, alerted: 0 });
  }

  let alerted = 0;
  for (const doc of snap.docs) {
    const d = doc.data() || {};
    const needsSince = Number(d.needsHumanSinceMs || 0);
    const lastAdmin = Number(d.lastAdminAtMs || 0);
    const reminderCount = Number(d.urgentReminderCount || 0);
    const lastReminder = Number(d.lastUrgentReminderAtMs || 0);

    // Ya respondido o sin marca de escalamiento o ya alcanzó el máximo de insistencias
    if (!needsSince || lastAdmin >= needsSince || reminderCount >= MAX_URGENT_REMINDERS) continue;

    const elapsedSinceNeed = now - needsSince;
    const elapsedSinceLast = lastReminder ? now - lastReminder : elapsedSinceNeed;
    if (elapsedSinceNeed < REMINDER_INTERVAL_MS || elapsedSinceLast < REMINDER_INTERVAL_MS) continue;

    const mins = Math.max(1, Math.round(elapsedSinceNeed / 60_000));
    const clientName = String(d.name || 'Cliente');

    await sendTeamPushAlert({
      title: `🚨 SIN RESPONDER (${mins} min) · ${clientName}`,
      body: `Cliente +${doc.id} espera un asesor en WhatsApp. Toca para responder ahora.`,
      phone: doc.id,
      kind: 'unanswered_urgent',
      urgent: true,
    });

    await doc.ref.set(
      {
        urgentReminderCount: reminderCount + 1,
        lastUrgentReminderAtMs: now,
      },
      { merge: true },
    );
    alerted += 1;
  }

  return NextResponse.json({ ok: true, checked: snap.size, alerted });
}

export async function GET(req: NextRequest) {
  return runReminders(req);
}

export async function POST(req: NextRequest) {
  return runReminders(req);
}
