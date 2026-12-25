import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getAdminSession } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface RideChatMessage {
  id: string;
  sender: 'PASSENGER' | 'DRIVER';
  text: string;
  createdAtMs: number;
}

export interface RideChatThread {
  rideId: string;
  status: string;
  serviceType: string;
  passengerName: string;
  driverName: string;
  pickupName: string;
  destinationName: string;
  price: number;
  createdAtMs: number;
  lastMessageAtMs: number;
  messageCount: number;
  messages: RideChatMessage[];
}

const CACHE_TTL_MS = 20_000;
let cached: { atMs: number; threads: RideChatThread[] } | null = null;

function toMs(v: unknown): number {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const parsed = Date.parse(v);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof v === 'object' && v !== null) {
    const rec = v as { toMillis?: () => number; _seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec._seconds === 'number') return rec._seconds * 1000;
  }
  return 0;
}

function placeLabel(p: unknown): string {
  if (!p) return '';
  if (typeof p === 'string') return p;
  if (typeof p === 'object') {
    const o = p as { name?: string; address?: string };
    return o.name || o.address || '';
  }
  return '';
}

/**
 * GET /api/admin/ride-chats
 * Devuelve las conversaciones de viajes recientes (pasajero ↔ conductor) ordenadas como chats.
 * Accesible para ADMIN (Fernando) y MANAGER (Eric). Sin datos privados (teléfonos/emails).
 */
export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const now = Date.now();
  const force = req.nextUrl.searchParams.get('fresh') === '1';
  if (!force && cached && now - cached.atMs < CACHE_TTL_MS) {
    return NextResponse.json({ ok: true, threads: cached.threads, cached: true });
  }

  try {
    const snap = await db
      .collection('rides')
      .orderBy('createdAtMs', 'desc')
      .limit(45)
      .get()
      .catch(async () => db.collection('rides').limit(45).get());

    const msgSnaps = await Promise.all(
      snap.docs.map((doc) => doc.ref.collection('messages').get().catch(() => null)),
    );

    const threads: RideChatThread[] = [];

    for (let i = 0; i < snap.docs.length; i++) {
      const doc = snap.docs[i];
      const mSnap = msgSnaps[i];
      if (!mSnap || mSnap.empty) continue;

      const r = doc.data();
      const messages: RideChatMessage[] = mSnap.docs
        .map((md) => {
          const m = md.data();
          const serverMs = toMs(m.createdAt);
          const clientMs = toMs(m.createdAtMs);
          return {
            id: md.id,
            sender: (m.sender === 'DRIVER' ? 'DRIVER' : 'PASSENGER') as 'PASSENGER' | 'DRIVER',
            text: String(m.text ?? '').trim(),
            createdAtMs: serverMs || clientMs || 0,
          };
        })
        .filter((m) => m.text.length > 0)
        .sort((a, b) => a.createdAtMs - b.createdAtMs);

      if (messages.length === 0) continue;

      const lastMessageAtMs = messages[messages.length - 1]?.createdAtMs || toMs(r.createdAtMs);
      threads.push({
        rideId: doc.id,
        status: String(r.status || 'UNKNOWN'),
        serviceType: String(r.serviceType || r.vehicleType || 'MOTOTAXI'),
        passengerName: String(r.passengerName || 'Pasajero'),
        driverName: String(r.driverName || 'Sin conductor'),
        pickupName: placeLabel(r.pickup),
        destinationName: placeLabel(r.destination),
        price: typeof r.price === 'number' ? r.price : 0,
        createdAtMs: toMs(r.createdAtMs) || toMs(r.createdAt),
        lastMessageAtMs,
        messageCount: messages.length,
        messages,
      });
    }

    threads.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
    cached = { atMs: now, threads };

    return NextResponse.json({ ok: true, threads });
  } catch (err) {
    console.error('[ride-chats] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'No se pudieron cargar los chats de viajes.' },
      { status: 500 },
    );
  }
}
