import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface WeeklyTopDriver {
  rank: number;
  driverId: string;
  displayName: string;
  vehicleType: string;
  completedTrips: number;
  isFeatured: boolean;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 min cache en servidor
let cached: { at: number; top: WeeklyTopDriver[]; featuredIds: string[] } | null = null;

function shortName(raw: unknown): string {
  const parts = String(raw || 'Conductor')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Conductor';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

function tsOf(x: Record<string, unknown>): number {
  for (const k of ['completedAtMs', 'updatedAtMs', 'createdAtMs', 'timestamp', 'updatedAt', 'createdAt']) {
    const v = x[k];
    if (typeof v === 'number' && v > 1e12) return v;
    if (v && typeof (v as { toMillis?: () => number }).toMillis === 'function') {
      return (v as { toMillis: () => number }).toMillis();
    }
    if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return Date.parse(v);
  }
  return 0;
}

export async function GET() {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return NextResponse.json(
      { ok: true, top: cached.top, featuredIds: cached.featuredIds },
      { headers: { 'Cache-Control': 'public, s-maxage=180, stale-while-revalidate=300' } },
    );
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ ok: true, top: [], featuredIds: [] });
  }

  try {
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const [ridesSnap, delSnap, usersSnap] = await Promise.all([
      db.collection('rides').where('status', '==', 'COMPLETED').get(),
      db.collection('delivery_orders').where('status', '==', 'DELIVERED').get(),
      db.collection('users').where('role', '==', 'DRIVER').get(),
    ]);

    const userMap = new Map<string, { name: string; vehicleType: string }>();
    usersSnap.forEach((d) => {
      const u = d.data();
      userMap.set(d.id, {
        name: shortName(u.name),
        vehicleType: String(u.vehicleType || 'MOTOTAXI'),
      });
    });

    const weekCounts = new Map<string, number>();
    const allTimeCounts = new Map<string, number>();

    ridesSnap.forEach((d) => {
      const r = d.data();
      const id = String(r.driverId || '');
      if (!id) return;
      allTimeCounts.set(id, (allTimeCounts.get(id) || 0) + 1);
      if (tsOf(r) >= weekAgo) {
        weekCounts.set(id, (weekCounts.get(id) || 0) + 1);
      }
    });

    delSnap.forEach((d) => {
      const o = d.data();
      const id = String(o.driverId || '');
      if (!id) return;
      allTimeCounts.set(id, (allTimeCounts.get(id) || 0) + 1);
      if (tsOf(o) >= weekAgo) {
        weekCounts.set(id, (weekCounts.get(id) || 0) + 1);
      }
    });

    // Si en los últimos 7 días hay < 3 conductores con carreras, complementamos con los mejores del mes/histórico
    const source = weekCounts.size >= 3 ? weekCounts : allTimeCounts;
    const sorted = Array.from(source.entries())
      .filter(([id]) => userMap.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    const top: WeeklyTopDriver[] = sorted.map(([driverId, completedTrips], i) => {
      const info = userMap.get(driverId)!;
      const rank = i + 1;
      return {
        rank,
        driverId,
        displayName: info.name,
        vehicleType: info.vehicleType,
        completedTrips,
        isFeatured: rank <= 3,
      };
    });

    const featuredIds = top.filter((t) => t.isFeatured).map((t) => t.driverId);
    cached = { at: now, top, featuredIds };

    return NextResponse.json(
      { ok: true, top, featuredIds },
      { headers: { 'Cache-Control': 'public, s-maxage=180, stale-while-revalidate=300' } },
    );
  } catch (e) {
    console.warn('GET /api/driver/top-weekly error:', e);
    return NextResponse.json({
      ok: true,
      top: cached?.top || [],
      featuredIds: cached?.featuredIds || [],
    });
  }
}
