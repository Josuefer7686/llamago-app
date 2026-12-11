import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isAdminRequest } from '@/lib/adminAuth';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const snap = await db.collection('play_testers').get();
    const testers = snap.docs.map(d => {
      const x = d.data();
      return { id: d.id, email: x.email || '', name: x.name || '', role: x.role, clicks: x.playClicks || 0, createdAt: x.createdAt?.toMillis?.() || 0, copied: Boolean(x.copiedAt) && x.copiedEmail === x.email };
    }).sort((a, b) => b.createdAt - a.createdAt);
    return NextResponse.json({ ok: true, testers });
  } catch { return NextResponse.json({ ok: false }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const { testers } = await req.json();
    if (!Array.isArray(testers) || testers.length === 0 || testers.length > 400 || testers.some(t => typeof t.id !== 'string' || !t.id || t.id.includes('/') || typeof t.email !== 'string')) return NextResponse.json({ ok: false }, { status: 400 });
    const marked = await db.runTransaction(async tx => {
      const refs = testers.map(t => db.collection('play_testers').doc(t.id));
      const snapshots = await tx.getAll(...refs);
      const ids: string[] = [];
      snapshots.forEach((snapshot, index) => {
        const data = snapshot.data();
        if (data && data.email === testers[index].email) {
          tx.update(snapshot.ref, { copiedAt: FieldValue.serverTimestamp(), copiedEmail: data.email });
          ids.push(snapshot.id);
        }
      });
      return ids;
    });
    return NextResponse.json({ ok: true, marked });
  } catch { return NextResponse.json({ ok: false }, { status: 500 }); }
}
