import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getAdminSession } from '@/lib/adminAuth';
import { regionAt } from '@/lib/regions';
import { startOfBoliviaDay } from '@/lib/boliviaTime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONLINE_MS = 3 * 60 * 1000;
const ACTIVE_STATUSES = new Set(['SEARCHING_DRIVER', 'GOING_TO_PASSENGER', 'ARRIVED', 'IN_PROGRESS', 'ACCEPTED']);

/**
 * GET /api/admin/overview-basic
 * Resumen operativo seguro para el perfil MANAGER (Eric) y ADMIN (Fernando).
 * Solo entrega conteos en vivo (conductores en línea, viajes activos, viajes hoy y chats WA pendientes).
 * NUNCA expone recargas, saldos, teléfonos privados ni documentos crudos de usuarios.
 */
export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const now = Date.now();
  const todayStart = startOfBoliviaDay(now);

  try {
    const [onlineSnap, ridesSnap, todayDoneSnap, waSnap] = await Promise.all([
      db.collection('online_drivers').get(),
      db.collection('rides').where('createdAtMs', '>=', now - 6 * 60 * 60 * 1000).get().catch(() => db.collection('rides').limit(100).get()),
      db.collection('rides').where('completedAtMs', '>=', todayStart).get(),
      db.collection('whatsapp_chats').where('humanPauseUntilMs', '>', now).get().catch(() => null),
    ]);

    let onlineTotal = 0;
    const byRegion: Record<string, number> = { RIBERALTA: 0, SANTA_CRUZ: 0 };

    onlineSnap.forEach((doc) => {
      const d = doc.data() || {};
      const last =
        typeof d.lastActive?.toMillis === 'function'
          ? d.lastActive.toMillis()
          : Number(d.lastActiveMs || d.connectedAtMs || 0);
      if (!last || now - last > ONLINE_MS) return;
      onlineTotal += 1;
      const loc = d.currentLocation;
      const reg =
        (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? regionAt(loc.lat, loc.lng) : null) || 'RIBERALTA';
      byRegion[reg] = (byRegion[reg] || 0) + 1;
    });

    let activeRides = 0;
    let searchingRides = 0;
    ridesSnap.forEach((doc) => {
      const status = String(doc.data()?.status || '');
      if (ACTIVE_STATUSES.has(status)) activeRides += 1;
      if (status === 'SEARCHING_DRIVER') searchingRides += 1;
    });

    let waWaitingHuman = 0;
    if (waSnap) {
      waSnap.forEach((doc) => {
        const d = doc.data() || {};
        const lastUser = Number(d.lastUserAtMs || 0);
        const lastAdmin = Number(d.lastAdminAtMs || 0);
        if (lastUser > lastAdmin) waWaitingHuman += 1;
      });
    }

    return NextResponse.json({
      ok: true,
      role: session.role,
      updatedAtMs: now,
      onlineDrivers: onlineTotal,
      driversByRegion: byRegion,
      activeRides,
      searchingRides,
      todayCompletedTrips: todayDoneSnap.size,
      whatsappWaitingHuman: waWaitingHuman,
    });
  } catch (err) {
    console.error('[overview-basic] Error:', err);
    return NextResponse.json({ ok: false, error: 'No se pudo cargar el resumen.' }, { status: 500 });
  }
}
