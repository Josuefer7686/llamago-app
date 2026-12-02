import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { REWARDS_DOC, SAMPLE_MISSIONS, levelFor, mergeConfig } from '@/lib/rewards';
import {
  adminAdjustPoints, adminRevokeReferral, clearRewardsCache, normalizeMission, normalizeRewards, readMissions, readRewardsConfig,
} from '@/lib/rewardsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (v: unknown, status = 200) => NextResponse.json(v, { status });

/** Todo lo del Centro de Recompensas para el panel: campaña, misiones, conductores, invitados y premios. */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return json({ ok: false }, 401);
  const db = getAdminDb();
  if (!db) return json({ ok: false, error: 'Firebase Admin sin configurar' }, 503);
  const [cfg, missions, drivers, referrals, prizes] = await Promise.all([
    readRewardsConfig(db, true),
    readMissions(db, true),
    db.collection('driver_rewards').orderBy('points', 'desc').limit(300).get(),
    db.collection('referrals').orderBy('createdAtMs', 'desc').limit(300).get(),
    db.collection('reward_prizes').orderBy('createdAtMs', 'desc').limit(200).get(),
  ]);
  return json({
    ok: true,
    config: cfg,
    missions,
    drivers: drivers.docs.map((d) => {
      const s = normalizeRewards(d.data(), d.id);
      return { uid: d.id, name: s.name, code: s.code, points: s.points, level: levelFor(s.points, cfg.levels).current.name, referrals: s.referrals, totalRides: s.totalRides, totalDeliveries: s.totalDeliveries, updatedAtMs: s.updatedAtMs };
    }),
    referrals: referrals.docs.map((d) => ({ id: d.id, ...d.data() })),
    prizes: prizes.docs.map((d) => ({ id: d.id, ...d.data() })),
  });
}

export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return json({ ok: false }, 401);
  const db = getAdminDb();
  if (!db) return json({ ok: false, error: 'Firebase Admin sin configurar' }, 503);
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '');

  try {
    switch (action) {
      case 'saveConfig': {
        const cfg = mergeConfig(body.config);
        await db.doc(REWARDS_DOC).set({ ...cfg, updatedAtMs: Date.now() });
        clearRewardsCache();
        return json({ ok: true, config: cfg });
      }
      case 'saveMission': {
        const id = String(body.mission?.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        const ref = id ? db.collection('reward_missions').doc(id) : db.collection('reward_missions').doc();
        const m = normalizeMission(ref.id, body.mission);
        const { id: _omit, ...data } = m;
        void _omit;
        await ref.set({ ...data, updatedAtMs: Date.now() });
        clearRewardsCache();
        return json({ ok: true, mission: m });
      }
      case 'deleteMission': {
        const id = String(body.id || '').replace(/[^A-Za-z0-9_-]/g, '');
        if (!id) return json({ ok: false, error: 'Falta la misión' }, 400);
        await db.collection('reward_missions').doc(id).delete();
        clearRewardsCache();
        return json({ ok: true });
      }
      case 'seed': {
        const existing = await db.collection('reward_missions').limit(1).get();
        const batch = db.batch();
        if (existing.empty) SAMPLE_MISSIONS.forEach((m) => batch.set(db.collection('reward_missions').doc(), { ...m, updatedAtMs: Date.now() }));
        const cfgSnap = await db.doc(REWARDS_DOC).get();
        if (!cfgSnap.exists) batch.set(db.doc(REWARDS_DOC), { ...mergeConfig(null), updatedAtMs: Date.now() });
        await batch.commit();
        clearRewardsCache();
        return json({ ok: true, seededMissions: existing.empty });
      }
      case 'revokeReferral': {
        const res = await adminRevokeReferral(db, String(body.passengerId || ''));
        return json(res, res.ok ? 200 : 400);
      }
      case 'adjustPoints': {
        const res = await adminAdjustPoints(db, String(body.uid || ''), Number(body.delta), String(body.reason || ''));
        return json(res, res.ok ? 200 : 400);
      }
      case 'prizeDelivered': {
        const id = String(body.id || '');
        const ref = db.collection('reward_prizes').doc(id);
        if (!id || !(await ref.get()).exists) return json({ ok: false, error: 'No existe' }, 404);
        const delivered = body.delivered !== false;
        await ref.update({ status: delivered ? 'DELIVERED' : 'PENDING', deliveredAtMs: delivered ? Date.now() : null });
        return json({ ok: true });
      }
    }
  } catch (e: any) {
    console.warn('admin/rewards', e);
    return json({ ok: false, error: e?.message || 'Error' }, 500);
  }
  return json({ ok: false, error: 'Acción no válida' }, 400);
}
