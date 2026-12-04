import { randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { PHOTO_FIELDS, itemImageKey, restaurantImageKey, type PhotoField } from '@/lib/business';
import { saveImage, validImage } from '@/lib/imageStore';
import { hashPassword } from '@/lib/restaurantAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/** Negocios que se registraron solos desde el portal (/restaurante), con sus productos y las solicitudes de publicidad. */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const [rs, items, ads] = await Promise.all([
    db.collection('restaurants').where('status', 'in', ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED']).get(),
    db.collection('menu_items').get(),
    db.collection('ad_requests').where('status', '==', 'NEW').get(),
  ]);
  const ids = new Set(rs.docs.map((d) => d.id));
  const byRest = new Map<string, any[]>();
  for (const d of items.docs) {
    const x = d.data();
    if (!ids.has(x.restaurantId)) continue;
    (byRest.get(x.restaurantId) || byRest.set(x.restaurantId, []).get(x.restaurantId)!).push({
      id: d.id, name: x.name, price: x.price, category: x.category, photo: x.photo || '', photoState: x.photoState || (x.photo ? 'ORIGINAL' : ''),
    });
  }
  return NextResponse.json({
    ok: true,
    restaurants: rs.docs.map((d) => ({ id: d.id, ...d.data(), items: byRest.get(d.id) || [] })),
    adRequests: ads.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => b.createdAtMs - a.createdAtMs),
  });
}

export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const bad = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });
  const id = text(b.id, 80);
  const rRef = db.collection('restaurants').doc(id);

  switch (b.action) {
    case 'approve': {
      const r = (await rRef.get()).data();
      if (!r) return bad('El negocio no existe.');
      await rRef.update({ status: 'APPROVED', active: true, open: false, approvedAtMs: Date.now(), rejectReason: FieldValue.delete() });
      return NextResponse.json({ ok: true });
    }
    case 'reject': {
      const reason = text(b.reason, 200);
      if (reason.length < 3) return bad('Escribe el motivo, así el dueño sabe qué corregir.');
      if (!(await rRef.get()).exists) return bad('El negocio no existe.');
      await rRef.update({ status: 'REJECTED', active: false, open: false, rejectReason: reason });
      return NextResponse.json({ ok: true });
    }
    case 'replacePhoto': {
      // Foto mejorada: reemplaza la del dueño y queda marcada como lista
      const field = String(b.field);
      if (!validImage(b.data)) return bad('La foto no es válida o pesa demasiado (máx. ~300 KB).');
      if (field === 'item') {
        const itemId = text(b.itemId, 60);
        const it = (await db.collection('menu_items').doc(itemId).get()).data();
        if (!it || it.restaurantId !== id) return bad('Ese producto no es de este negocio.');
        const { url } = await saveImage(db, itemImageKey(itemId), id, b.data);
        await db.collection('menu_items').doc(itemId).update({ photo: url, photoState: 'ENHANCED' });
        return NextResponse.json({ ok: true, url });
      }
      if (!PHOTO_FIELDS.includes(field as PhotoField)) return bad('Foto inválida.');
      if (!(await rRef.get()).exists) return bad('El negocio no existe.');
      const { url } = await saveImage(db, restaurantImageKey(id, field as PhotoField), id, b.data);
      await rRef.set({ [field === 'cover' ? 'coverUrl' : 'logoUrl']: url, photoStates: { [field]: 'ENHANCED' } }, { merge: true });
      return NextResponse.json({ ok: true, url });
    }
    case 'markEnhanced': {
      // La foto ya estaba bien: se marca como revisada sin cambiarla
      const field = String(b.field);
      if (field === 'item') await db.collection('menu_items').doc(text(b.itemId, 60)).update({ photoState: 'ENHANCED' });
      else if (PHOTO_FIELDS.includes(field as PhotoField)) await rRef.set({ photoStates: { [field]: 'ENHANCED' } }, { merge: true });
      else return bad('Foto inválida.');
      return NextResponse.json({ ok: true });
    }
    case 'resetPassword': {
      const r = (await rRef.get()).data();
      if (!r?.ownerId) return bad('Este negocio no tiene cuenta en el portal.');
      const temp = randomBytes(4).toString('hex'); // 8 caracteres
      await db.collection('restaurant_accounts').doc(String(r.ownerId)).update(hashPassword(temp));
      return NextResponse.json({ ok: true, password: temp, phone: r.phone });
    }
    case 'closeAdRequest': {
      await db.collection('ad_requests').doc(id).update({ status: 'DONE', doneAtMs: Date.now() });
      return NextResponse.json({ ok: true });
    }
    default:
      return bad('Acción inválida.');
  }
}
