import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminSession, isAdminRequest } from '@/lib/adminAuth';
import { notifyAdmin } from '@/lib/safety';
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

const EMAIL_RE = /^[a-z0-9._%+-]+@gmail\.com$/i;

export async function POST(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const body = await req.json();

    // Acción disponible para ADMIN y MANAGER (Eric): registrar un Gmail en la cola de Play Console.
    // Nota: Google Play Developer API no ofrece endpoint público para agregar emails automáticamente
    // a listas de prueba cerrada, por lo que se registra en `play_testers` y avisa al Admin.
    if (body?.action === 'add_gmail') {
      const email = String(body?.email || '').trim().toLowerCase();
      const name = String(body?.name || '').trim().slice(0, 80);
      const phone = String(body?.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
      if (!EMAIL_RE.test(email)) {
        return NextResponse.json({ ok: false, error: 'Ingresa un correo @gmail.com válido.' }, { status: 400 });
      }
      const docId = `wa_${email.replace(/[^a-z0-9]/g, '_')}`;
      await db.collection('play_testers').doc(docId).set(
        {
          email,
          name: name || 'Cliente WhatsApp',
          phone,
          role: 'PASSENGER',
          source: 'whatsapp_panel',
          addedBy: session.user,
          createdAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      if (phone) {
        const cleanPhone = phone.replace(/[^\d]/g, '');
        if (cleanPhone) {
          await db.collection('whatsapp_chats').doc(cleanPhone).set(
            { pendingGmail: FieldValue.delete(), playAccessQueuedEmail: email, playAccessQueuedAtMs: Date.now() },
            { merge: true },
          ).catch(() => {});
        }
      }
      await notifyAdmin(
        `✅ Gmail agregado a cola Play Console por ${session.name}\nCorreo: ${email}${name ? `\nNombre: ${name}` : ''}`,
      ).catch(() => {});
      return NextResponse.json({ ok: true, id: docId, email, queued: true });
    }

    // Marcar como copiados sigue siendo exclusivo del ADMIN principal (Fernando)
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ ok: false, error: 'Solo el administrador puede marcar la lista.' }, { status: 403 });
    }

    const { testers } = body;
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
