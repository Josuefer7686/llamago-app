import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface TopPlaceItem {
  name: string;
  lat: number;
  lng: number;
  count: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 min en memoria para ahorrar lecturas de Firestore
let cached: { at: number; items: TopPlaceItem[] } | null = null;

// Patrones de pines genéricos marcados en el mapa o "acordar en persona" que NO deben entrar al Top
const EXCLUDED_PATTERNS = [
  /en\s*el\s*mapa/i,
  /ubicaci[oó]n\s*(marcad|actual|seleccionad|fijad|elegid)/i,
  /punto\s*(marcad|seleccionad|elegid|fijad)/i,
  /acordar\s*en/i,
  /^mi\s*ubicaci[oó]n/i,
  /^destino\s*(marcado|elegido|personalizado)/i,
  /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/,
];

function isValidNamedDestination(name: string): boolean {
  const clean = name.trim();
  if (clean.length < 3 || clean.length > 70) return false;
  return !EXCLUDED_PATTERNS.some((re) => re.test(clean));
}

function normalizeKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export async function GET() {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return NextResponse.json(
      { ok: true, places: cached.items },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ ok: true, places: [] });
  }

  try {
    const snap = await db.collection('rides').get();
    const map = new Map<string, { name: string; latSum: number; lngSum: number; count: number }>();

    snap.forEach((doc) => {
      const r = doc.data();
      const dest = r.destinationLocation || r.destination || null;
      const rawName =
        (typeof dest?.name === 'string' && dest.name) ||
        (typeof r.destinationName === 'string' && r.destinationName) ||
        (typeof r.destination === 'string' && r.destination) ||
        '';
      const lat = Number(dest?.lat ?? r.destinationLat);
      const lng = Number(dest?.lng ?? r.destinationLng);

      if (!isValidNamedDestination(rawName)) return;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return;

      const key = normalizeKey(rawName);
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
        prev.latSum += lat;
        prev.lngSum += lng;
      } else {
        map.set(key, { name: rawName.trim(), latSum: lat, lngSum: lng, count: 1 });
      }
    });

    const ranked: TopPlaceItem[] = Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((x) => ({
        name: x.name,
        lat: Number((x.latSum / x.count).toFixed(6)),
        lng: Number((x.lngSum / x.count).toFixed(6)),
        count: x.count,
      }));

    cached = { at: now, items: ranked };
    return NextResponse.json(
      { ok: true, places: ranked },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch (e) {
    console.warn('GET /api/places/top error:', e);
    return NextResponse.json({ ok: true, places: cached?.items || [] });
  }
}
