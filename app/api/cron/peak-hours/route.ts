import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { sendPush } from '@/lib/push';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Alerta push automática de Horas Pico en Riberalta (15:45 y 19:45 hora Bolivia).
 * Envía recordatorio a conductores aprobados que aún no están conectados (idempotente por día+bloque).
 * Autorización: "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET || '';
  const sent = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const ok =
    secret.length >= 16 &&
    sent.length === secret.length &&
    timingSafeEqual(Buffer.from(sent), Buffer.from(secret));
  if (!ok) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  try {
    // Hora actual en Bolivia (UTC-4)
    const bo = new Date(Date.now() - 4 * 3600 * 1000);
    const dayKey = bo.toISOString().slice(0, 10);
    const hour = bo.getUTCHours();
    const forcedSlot = req.nextUrl.searchParams.get('slot');
    const slot = forcedSlot === 'afternoon' || forcedSlot === 'night'
      ? forcedSlot
      : hour < 18
        ? 'afternoon'
        : 'night';
    const runKey = `${dayKey}_${slot}`;

    const cfgRef = db.collection('system_config').doc('peak_hour_pushes');
    const cfgSnap = await cfgRef.get();
    if (cfgSnap.data()?.lastRunKey === runKey && req.nextUrl.searchParams.get('force') !== '1') {
      return NextResponse.json({ ok: true, skipped: true, runKey });
    }

    const [driversSnap, onlineSnap] = await Promise.all([
      db.collection('users').where('role', '==', 'DRIVER').get(),
      db.collection('online_drivers').get(),
    ]);

    const freshCutoff = Date.now() - 4 * 60 * 1000;
    const alreadyOnline = new Set<string>();
    onlineSnap.forEach((d) => {
      const x = d.data();
      const ts = Number(x.lastSeenMs || x.updatedAtMs || x.updatedAt?.toMillis?.() || 0);
      if (ts >= freshCutoff) alreadyOnline.add(d.id);
    });

    const targetUids: string[] = [];
    driversSnap.forEach((d) => {
      const u = d.data();
      const approved = String(u.verificationStatus || '').toUpperCase() === 'APPROVED';
      if (approved && !alreadyOnline.has(d.id)) {
        targetUids.push(d.id);
      }
    });

    const payload =
      slot === 'afternoon'
        ? {
            title: '🔥 ¡Hora pico en Riberalta!',
            body: 'De 16:00 a 19:00 suben los pedidos. Conéctate ahora y agarra carreras en LlamaGO.',
            tag: `peak-${runKey}`,
            urgent: true,
            url: '/',
          }
        : {
            title: '🔥 ¡Hora pico nocturna en LlamaGO!',
            body: 'De 20:00 a 23:00 es cuando más piden moto y auto. ¡Conéctate ahora!',
            tag: `peak-${runKey}`,
            urgent: true,
            url: '/',
          };

    let sentCount = 0;
    for (let i = 0; i < targetUids.length; i += 70) {
      sentCount += await sendPush(targetUids.slice(i, i + 70), payload);
    }

    await cfgRef.set({ lastRunKey: runKey, lastSentAtMs: Date.now(), lastSentCount: sentCount }, { merge: true });

    return NextResponse.json({
      ok: true,
      runKey,
      offlineApprovedDrivers: targetUids.length,
      sentCount,
    });
  } catch (e) {
    console.error('cron peak-hours error:', e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
