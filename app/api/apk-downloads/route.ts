import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const BASELINE = 1000;

// La base es una cifra inicial configurada, no un recuento histórico verificado.
export async function GET() {
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const snapshot = await db.collection('system_stats').doc('apk_downloads').get();
    const count = Number(snapshot.data()?.starts || 0);
    return NextResponse.json({ ok: true, total: BASELINE + Math.max(0, count) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

// Cuenta inicios de descarga, no instalaciones ni descargas completadas.
export async function POST() {
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    await db.collection('system_stats').doc('apk_downloads').set({ starts: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
