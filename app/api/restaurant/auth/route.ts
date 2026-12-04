import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { normalizePhone } from '@/lib/business';
import { REST_COOKIE, REST_COOKIE_MAX_AGE, checkPassword, countTry, createRestToken, getRestSession, hashPassword, restAuthConfigured, tooManyTries } from '@/lib/restaurantAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const ipOf = (req: NextRequest) => (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();

function withCookie(res: NextResponse, accountId: string) {
  res.cookies.set(REST_COOKIE, createRestToken(accountId), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: REST_COOKIE_MAX_AGE,
  });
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
    res.cookies.set(REST_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    return res;
  }

  const phone = normalizePhone(b.phone);
  const password = String(b.password ?? '');
  if (!phone) return bad('Escribe tu número de celular (8 dígitos, empieza con 6 o 7).');
  if (tooManyTries(ip)) return bad('Demasiados intentos. Espera unos minutos y vuelve a probar.', 429);

  if (b.action === 'register') {
    const ownerName = clean(b.ownerName, 60);
    if (ownerName.length < 2) return bad('Escribe tu nombre.');
    if (password.length < 6 || password.length > 80) return bad('La contraseña debe tener al menos 6 caracteres.');
    countTry(ip);
    const accountId = `acc_${phone}`;
    const accRef = db.collection('restaurant_accounts').doc(accountId);
    if ((await accRef.get()).exists) return bad('Ese número ya tiene una cuenta. Toca "Ya tengo cuenta" para entrar.');
    const restaurantId = `rest-${randomBytes(5).toString('hex')}`;
    const { salt, hash } = hashPassword(password);
    const now = Date.now();
    const batch = db.batch();
    batch.create(accRef, { phone, ownerName, salt, hash, restaurantId, createdAtMs: now });
    // Borrador: no se ve en la app hasta que lo apruebe el administrador
    batch.set(db.collection('restaurants').doc(restaurantId), {
      name: '', description: '', category: 'Almuerzos', kind: 'RESTAURANT', businessType: 'restaurante', coverUrl: '', logoUrl: '',
      address: '', lat: 0, lng: 0, phone, hours: '', open: false, active: false, prepMinutes: 20, minOrder: 0, rating: 0,
      status: 'DRAFT', ownerId: accountId, ownerName, createdAtMs: now, photoStates: {},
    });
    try { await batch.commit(); } catch { return bad('Ese número ya tiene una cuenta. Toca "Ya tengo cuenta" para entrar.'); }
    return withCookie(NextResponse.json({ ok: true }), accountId);
  }

  if (b.action === 'login') {
    const accountId = `acc_${phone}`;
    const d = (await db.collection('restaurant_accounts').doc(accountId).get()).data();
    if (!d || !checkPassword(password, String(d.salt), String(d.hash))) {
      countTry(ip);
      return bad('Número o contraseña incorrectos.', 401);
    }
    return withCookie(NextResponse.json({ ok: true }), accountId);
  }

  return bad('Acción inválida.');
}
