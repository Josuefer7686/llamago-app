import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { businessType, normalizePhone } from '@/lib/business';
import { REST_COOKIE, REST_COOKIE_MAX_AGE, checkPassword, countTry, createRestToken, getRestSession, hashPassword, restAuthConfigured, tooManyTries } from '@/lib/restaurantAuth';
import { DEMO_ACCOUNT_ID, DEMO_PHONE, checkDemoReviewerLogin } from '@/lib/restaurantDemo';
import { clearSessionSlot, setSessionSlot } from '@/lib/sessionCookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const ipOf = (req: NextRequest) => (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();

function withCookie(req: NextRequest, res: NextResponse, accountId: string) {
  setSessionSlot(req, res, 'r', createRestToken(accountId), REST_COOKIE, REST_COOKIE_MAX_AGE, 'lax');
  return res;
}

/** ¿Hay sesión? (el portal lo pregunta al abrir) */
export async function GET(req: NextRequest) {
  const s = await getRestSession(req);
  return NextResponse.json({ ok: true, loggedIn: !!s, configured: restAuthConfigured() });
}

export async function POST(req: NextRequest) {
  const db = getAdminDb();
  if (!db || !restAuthConfigured()) return NextResponse.json({ ok: false, error: 'El servicio no está disponible por ahora.' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
  const ip = ipOf(req);

  if (b.action === 'logout') {
    const res = NextResponse.json({ ok: true });
    clearSessionSlot(req, res, 'r', REST_COOKIE);
    return res;
  }

  const phone = normalizePhone(b.phone);
  const password = String(b.password ?? '');
  if (!phone) return bad('Escribe tu número de celular (8 dígitos, empieza con 6 o 7).');
  if (tooManyTries(ip)) return bad('Demasiados intentos. Espera unos minutos y vuelve a probar.', 429);

  if (b.action === 'register') {
    if (phone === DEMO_PHONE) return bad('Ese número está reservado. Usa "Entrar" para acceder.');
    const ownerName = clean(b.ownerName, 60);
    if (ownerName.length < 2) return bad('Escribe tu nombre.');
    if (password.length < 6 || password.length > 80) return bad('La contraseña debe tener al menos 6 caracteres.');
    countTry(ip);
    const accountId = `acc_${phone}`;
    const accRef = db.collection('restaurant_accounts').doc(accountId);
    if ((await accRef.get()).exists) return bad('Ese número ya tiene una cuenta. Toca "Ya tengo cuenta" para entrar.');
    const restaurantId = `rest-${randomBytes(5).toString('hex')}`;
    const { salt, hash } = hashPassword(password);
    const bt = businessType(b.businessType === 'tienda' ? 'tienda' : String(b.businessType || 'restaurante'));
    const now = Date.now();
    const batch = db.batch();
    batch.create(accRef, { phone, ownerName, salt, hash, restaurantId, createdAtMs: now });
    // Borrador: no se ve en la app hasta que lo apruebe el administrador
    batch.set(db.collection('restaurants').doc(restaurantId), {
      name: '',
      description: '',
      category: bt.kind === 'STORE' ? bt.label : 'Almuerzos',
      kind: bt.kind,
      businessType: bt.id,
      coverUrl: '',
      logoUrl: '',
      address: '',
      lat: 0,
      lng: 0,
      phone,
      hours: bt.kind === 'STORE' ? '08:00 a 21:00' : '11:00 a 22:00',
      open: false,
      active: false,
      prepMinutes: bt.kind === 'STORE' ? 10 : 20,
      minOrder: 0,
      rating: 0,
      customCategories: [],
      status: 'DRAFT',
      ownerId: accountId,
      ownerName,
      createdAtMs: now,
      photoStates: {},
    });
    try { await batch.commit(); } catch { return bad('Ese número ya tiene una cuenta. Toca "Ya tengo cuenta" para entrar.'); }
    return withCookie(req, NextResponse.json({ ok: true }), accountId);
  }

  if (b.action === 'login') {
    if (checkDemoReviewerLogin(phone, password)) {
      return withCookie(req, NextResponse.json({ ok: true }), DEMO_ACCOUNT_ID);
    }
    const accountId = `acc_${phone}`;
    const d = (await db.collection('restaurant_accounts').doc(accountId).get()).data();
    if (!d || !checkPassword(password, String(d.salt), String(d.hash))) {
      countTry(ip);
      return bad('Número o contraseña incorrectos.', 401);
    }
    return withCookie(req, NextResponse.json({ ok: true }), accountId);
  }

  return bad('Acción inválida.');
}
