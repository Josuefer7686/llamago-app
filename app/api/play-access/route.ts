import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = getAdminAuth();
  const db = getAdminDb();
  if (!auth || !db) return NextResponse.json({ error: 'Servicio temporalmente no disponible.' }, { status: 503 });
  try {
    const token = req.headers.get('authorization')?.replace(/^Bearer /, '') || '';
    const identity = await auth.verifyIdToken(token);
    if (!identity.email || !identity.email_verified || identity.firebase.sign_in_provider !== 'google.com') {
      return NextResponse.json({ error: 'Usa una cuenta de Google con correo verificado.' }, { status: 403 });
    }
    const body = await req.json();
    const ref = db.collection('play_testers').doc(identity.uid);
    const userRef = db.collection('users').doc(identity.uid);
    if (body.action === 'register' && (body.role === 'PASSENGER' || body.role === 'DRIVER')) {
      await db.runTransaction(async tx => {
        const [user, tester] = await Promise.all([tx.get(userRef), tx.get(ref)]);
        const existing = user.data();
        const hasPhone = String(existing?.phone || '').replace(/\D/g, '').length >= 8 && existing?.phone !== '59170000000';
        const chosenRole = existing && (existing.hasSelectedRole === true || (existing.role && hasPhone)) ? existing.role : body.role;
        if (!user.exists) {
          tx.set(userRef, { id: identity.uid, name: identity.name || identity.email!.split('@')[0], email: identity.email, phone: '', avatar: identity.picture || null, rating: null, ratingsCount: 0, trips: 0, role: chosenRole, hasSelectedRole: true, createdAt: FieldValue.serverTimestamp(), ...(chosenRole === 'DRIVER' ? { walletBalance: 0, freeTripsRemaining: 5, hasCompletedDriverTutorial: false } : {}) });
        } else if (!existing?.hasSelectedRole && !hasPhone) {
          tx.update(userRef, { role: chosenRole, hasSelectedRole: true, ...(chosenRole === 'DRIVER' ? { walletBalance: existing?.walletBalance ?? 0, freeTripsRemaining: existing?.freeTripsRemaining ?? 5, hasCompletedDriverTutorial: false } : {}) });
        }
        tx.set(ref, { email: identity.email, name: identity.name || '', role: chosenRole, updatedAt: FieldValue.serverTimestamp(), ...(!tester.exists ? { createdAt: FieldValue.serverTimestamp() } : {}) }, { merge: true });
      });
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'click') {
      const tester = await ref.get();
      if (!tester.exists) return NextResponse.json({ error: 'Completa tu registro primero.' }, { status: 403 });
      await ref.update({ playClicks: FieldValue.increment(1), lastPlayClickAt: FieldValue.serverTimestamp() });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  } catch (error) {
    console.error('play-access', error);
    return NextResponse.json({ error: 'No pudimos completar la solicitud. Intenta de nuevo.' }, { status: 400 });
  }
}
