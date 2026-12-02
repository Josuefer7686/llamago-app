import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { ensureDriverRewards, readMissions, readRewardsConfig } from '@/lib/rewardsServer';
import { inviteLink, referralOpen } from '@/lib/rewards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Centro de recompensas del conductor que pregunta: su estado, misiones activas, niveles, campaña y su link. */
export async function GET(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });
  const state = await ensureDriverRewards(db, uid);
  if (!state) return NextResponse.json({ ok: false, error: 'Solo para conductores.' }, { status: 403 });
  const [cfg, missions, user] = await Promise.all([readRewardsConfig(db), readMissions(db), db.collection('users').doc(uid).get()]);
  const origin = new URL(req.url).origin;
  return NextResponse.json({
    ok: true,
    state,
    missions: missions.filter((m) => m.active),
    levels: cfg.levels,
    referral: { ...cfg.referral, open: referralOpen(cfg) },
    pointsPerRide: cfg.pointsPerRide,
    pointsPerDelivery: cfg.pointsPerDelivery,
    link: inviteLink(state.code, origin.includes('localhost') || origin.includes('127.0.0.1') ? origin : 'https://llamago.vercel.app'),
    freeTripsRemaining: Number(user.data()?.freeTripsRemaining || 0),
  });
}
