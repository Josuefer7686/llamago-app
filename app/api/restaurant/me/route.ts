import { randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { notifyAdmin } from '@/lib/safety';
import { BUSINESS_TYPES, PHOTO_FIELDS, businessType, itemImageKey, missingForSubmit, normalizePhone, restaurantImageKey, type PhotoField } from '@/lib/business';
import { AD_PLANS, DELIVERY_CATEGORIES, type AdPlan, type ItemOption } from '@/lib/delivery';
import { deleteImages, saveImage, validImage } from '@/lib/imageStore';
import { checkPassword, getRestSession, hashPassword } from '@/lib/restaurantAuth';
import { getDemoMePayload, isDemoReviewerSession } from '@/lib/restaurantDemo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const money = (v: unknown, max = 5000) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : NaN; };
const options = (v: unknown): ItemOption[] =>
  (Array.isArray(v) ? v : []).slice(0, 12).map((o: any, i) => ({ id: text(o?.id, 24) || `o${i + 1}`, name: text(o?.name, 40), extra: money(o?.extra, 500) || 0 })).filter((o) => o.name);

const MAX_ITEMS = 300;
const COMIDA_DEFAULT: Record<string, string> = { restaurante: 'Almuerzos', pollos: 'Pollo', hamburguesas: 'Hamburguesas', 'salteñas': 'Salteñas', heladeria: 'Postres' };

export async function GET(req: NextRequest) {
  const s = await getRestSession(req);
  if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  if (isDemoReviewerSession(s.accountId)) return NextResponse.json(getDemoMePayload());
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const [r, items] = await Promise.all([
    db.collection('restaurants').doc(s.restaurantId).get(),
    db.collection('menu_items').where('restaurantId', '==', s.restaurantId).get(),
  ]);
  return NextResponse.json({
    ok: true,
    owner: { name: s.ownerName, phone: s.phone },
    restaurant: { id: r.id, ...r.data() },
    items: items.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => (a.createdAtMs || 0) - (b.createdAtMs || 0)),
  });
}

export async function POST(req: NextRequest) {
  const s = await getRestSession(req);
  if (!s) return NextResponse.json({ ok: false, error: 'Tu sesión venció. Entra de nuevo.' }, { status: 401 });
  if (isDemoReviewerSession(s.accountId)) return NextResponse.json({ ok: true });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'El servicio no está disponible por ahora.' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const bad = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });
  const rid = s.restaurantId;
  const rRef = db.collection('restaurants').doc(rid);
  const getR = async () => (await rRef.get()).data() as Record<string, any> | undefined;

  switch (b.action) {
    case 'saveProfile': {
      const p = b.profile || {};
      const cur = await getR();
      if (!cur) return bad('No encontramos tu negocio.');
      const name = text(p.name, 60);
      const t = BUSINESS_TYPES.find((x) => x.id === p.businessType) ?? businessType(cur.businessType);
      const businessLabel = t.id === 'otro' ? text(p.businessLabel, 30) : '';
      const lat = Number(p.lat), lng = Number(p.lng);
      const hasLoc = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
      const prep = Math.round(Number(p.prepMinutes));
      const minOrder = p.minOrder === '' || p.minOrder == null ? 0 : money(p.minOrder, 500);
      if (Number.isNaN(minOrder)) return bad('El pedido mínimo no es válido.');
      let phone = cur.phone;
      if (p.phone) { const ph = normalizePhone(p.phone); if (!ph) return bad('El celular del negocio no es válido.'); phone = ph; }
      const category = t.kind === 'STORE'
        ? (businessLabel || t.label)
        : ((DELIVERY_CATEGORIES as readonly string[]).includes(p.category) && p.category !== 'Todos' ? p.category : COMIDA_DEFAULT[t.id] || 'Almuerzos');
      const data: Record<string, unknown> = {
        businessType: t.id, businessLabel, kind: t.kind, category, phone,
        description: text(p.description, 160), hours: text(p.hours, 40), address: text(p.address, 120),
        prepMinutes: prep >= 5 && prep <= 90 ? prep : 20, minOrder,
      };
      if (Array.isArray(p.customCategories)) {
        data.customCategories = [...new Set(p.customCategories.map((c: unknown) => text(c, 30)).filter(Boolean))].slice(0, 25);
      }
      if (name) data.name = name;
      if (hasLoc) { data.lat = lat; data.lng = lng; }
      await rRef.set(data, { merge: true });
      return NextResponse.json({ ok: true });
    }

    case 'setPhoto': {
      const field = String(b.field) as PhotoField;
      if (!PHOTO_FIELDS.includes(field)) return bad('Foto inválida.');
      if (!validImage(b.data)) return bad('La foto no es válida o pesa demasiado. Prueba con otra.');
      const { url } = await saveImage(db, restaurantImageKey(rid, field), rid, b.data);
      await rRef.set({ [field === 'cover' ? 'coverUrl' : 'logoUrl']: url, photoStates: { [field]: 'ORIGINAL' } }, { merge: true });
      return NextResponse.json({ ok: true, url });
    }

    case 'saveItem': {
      const i = b.item || {};
      const name = text(i.name, 60);
      const price = money(i.price);
      if (name.length < 2) return bad('Escribe el nombre del producto.');
      if (Number.isNaN(price) || price <= 0) return bad('Pon el precio en Bs (mayor a 0).');
      let id = text(i.id, 60);
      let prev: Record<string, any> | undefined;
      if (id) {
        const snap = await db.collection('menu_items').doc(id).get();
        prev = snap.data();
        if (!prev || prev.restaurantId !== rid) return bad('Ese producto no es de tu negocio.');
      } else {
        if ((await db.collection('menu_items').where('restaurantId', '==', rid).count().get()).data().count >= MAX_ITEMS) return bad(`Llegaste al máximo de ${MAX_ITEMS} productos.`);
        id = `item-${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
      }
      let photo = String(prev?.photo || '');
      let photoState = prev?.photoState as string | undefined;
      if (i.photoData) {
        if (!validImage(i.photoData)) return bad('La foto no es válida o pesa demasiado.');
        photo = (await saveImage(db, itemImageKey(id), rid, i.photoData)).url;
        photoState = 'ORIGINAL';
      } else if (i.removePhoto) {
        photo = ''; photoState = undefined;
        await deleteImages(db, [itemImageKey(id)]);
      }
      const data = {
        restaurantId: rid, name, description: text(i.description, 140), price, photo, photoState: photoState ?? FieldValue.delete(),
        category: text(i.category, 30) || 'Menú', available: prev ? prev.available !== false : true,
        sizes: options(i.sizes), extras: options(i.extras), sauces: options(i.sauces),
        ...(prev ? {} : { createdAtMs: Date.now() }),
      };
      await db.collection('menu_items').doc(id).set(data, { merge: true });
      return NextResponse.json({ ok: true, id, photo });
    }

    case 'setAvailable':
    case 'deleteItem': {
      const id = text(b.id, 60);
      const ref = db.collection('menu_items').doc(id);
      const d = (await ref.get()).data();
      if (!d || d.restaurantId !== rid) return bad('Ese producto no es de tu negocio.');
      if (b.action === 'deleteItem') { await ref.delete(); await deleteImages(db, [itemImageKey(id)]); }
      else await ref.update({ available: !!b.available });
      return NextResponse.json({ ok: true });
    }

    case 'setOpen': {
      const cur = await getR();
      if (cur?.status && cur.status !== 'APPROVED') return bad('Tu negocio todavía no está publicado.');
      await rRef.update({ open: !!b.open });
      return NextResponse.json({ ok: true });
    }

    case 'submit': {
      const cur = await getR();
      if (!cur) return bad('No encontramos tu negocio.');
      if (cur.status && cur.status !== 'DRAFT' && cur.status !== 'REJECTED') return NextResponse.json({ ok: true });
      const items = (await db.collection('menu_items').where('restaurantId', '==', rid).count().get()).data().count;
      const miss = missingForSubmit(cur, items);
      if (miss.length) return bad(`Todavía falta: ${miss.join(', ')}.`);
      await rRef.update({ status: 'PENDING', submittedAtMs: Date.now(), rejectReason: FieldValue.delete(), active: false });
      void notifyAdmin(`🏪 Negocio nuevo por revisar: ${cur.name} (${businessType(cur.businessType).label})\nCel: +591 ${cur.phone}\nRevísalo en /admin → Negocios nuevos.`);
      return NextResponse.json({ ok: true });
    }

    case 'adRequest': {
      const plan = String(b.plan) as AdPlan;
      const weeks = Math.round(Number(b.weeks));
      if (!(plan in AD_PLANS)) return bad('Elige un plan.');
      if (!(weeks >= 1 && weeks <= 12)) return bad('Elige cuántas semanas.');
      const cur = await getR();
      if (cur?.status && cur.status !== 'APPROVED') return bad('Primero tu negocio debe estar publicado.');
      const last = (await db.collection('ad_requests').where('restaurantId', '==', rid).get()).docs.map((d) => Number(d.data().createdAtMs) || 0);
      if (last.some((t) => Date.now() - t < 6 * 3600 * 1000)) return bad('Ya enviaste una solicitud hace poco. Te contactaremos pronto.');
      await db.collection('ad_requests').add({ restaurantId: rid, restaurantName: cur?.name || '', phone: cur?.phone || s.phone, plan, weeks, amount: AD_PLANS[plan].weekly * weeks, status: 'NEW', createdAtMs: Date.now() });
      void notifyAdmin(`📣 Pide publicidad: ${cur?.name} quiere el plan ${AD_PLANS[plan].label} por ${weeks} semana(s) = Bs ${AD_PLANS[plan].weekly * weeks}\nCel: +591 ${cur?.phone || s.phone}`);
      return NextResponse.json({ ok: true });
    }

    case 'addCategory': {
      const cat = text(b.category, 30);
      if (cat.length < 2) return bad('Escribe un nombre de categoría válido.');
      const cur = await getR();
      const prev: string[] = Array.isArray(cur?.customCategories) ? cur.customCategories : [];
      const next = [...new Set([...prev, cat])].slice(0, 25);
      await rRef.set({ customCategories: next }, { merge: true });
      return NextResponse.json({ ok: true, customCategories: next });
    }

    case 'changePassword': {
      const accRef = db.collection('restaurant_accounts').doc(s.accountId);
      const d = (await accRef.get()).data();
      const next = String(b.newPassword ?? '');
      if (!d || !checkPassword(String(b.oldPassword ?? ''), String(d.salt), String(d.hash))) return bad('La contraseña actual no es correcta.');
      if (next.length < 6 || next.length > 80) return bad('La nueva contraseña debe tener al menos 6 caracteres.');
      await accRef.update(hashPassword(next));
      return NextResponse.json({ ok: true });
    }

    default:
      return bad('Acción inválida.');
  }
}
