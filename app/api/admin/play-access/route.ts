import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getAdminDb } from '@/lib/firebaseAdmin';
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const snap = await db.collection('play_testers').get();
    const testers = snap.docs.map(d => { const x = d.data(); return { email: x.email || '', name: x.name || '', role: x.role, clicks: x.playClicks || 0, createdAt: x.createdAt?.toMillis?.() || 0 }; }).sort((a, b) => b.createdAt - a.createdAt);
    return NextResponse.json({ ok: true, testers });
  } catch { return NextResponse.json({ ok: false }, { status: 500 }); }
}
