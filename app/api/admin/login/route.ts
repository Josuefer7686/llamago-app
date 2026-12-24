import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import {
  ADMIN_COOKIE,
  PINS_DOC_PATH,
  SESSION_HOURS,
  STAFF_PROFILES,
  adminAuthConfigured,
  clearFailures,
  createSessionToken,
  getAdminSession,
  getPinsStatus,
  isValidPin,
  rateLimited,
  registerFailure,
  setupInitialPin,
  verifyProfilePin,
} from '@/lib/adminAuth';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { clearSessionSlot, setSessionSlot } from '@/lib/sessionCookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const clientIp = (req: NextRequest) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';

/**
 * GET /api/admin/login
 * Devuelve la sesión actual + si cada perfil (`fernando`, `eric`) ya creó su PIN de 4 dígitos.
 */
export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  const pins = await getPinsStatus();
  return NextResponse.json({
    ok: session !== null,
    configured: adminAuthConfigured(),
    pins,
    profiles: [
      { ...STAFF_PROFILES.fernando, hasPin: pins.fernando, enabled: true },
      { ...STAFF_PROFILES.eric, hasPin: pins.eric, enabled: true },
    ],
    session: session
      ? { role: session.role, user: session.user, name: session.name, title: session.title, exp: session.exp }
      : null,
  });
}

/**
 * POST /api/admin/login
 * Body: `{ profile: 'fernando' | 'eric', pin: '1234', mode?: 'login' | 'setup' }`
 */
export async function POST(req: NextRequest) {
  if (!adminAuthConfigured()) {
    return NextResponse.json({ ok: false, error: 'Falta ADMIN_SESSION_SECRET en el servidor.' }, { status: 503 });
  }
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    return NextResponse.json({ ok: false, error: 'Demasiados intentos. Espera 10 minutos.' }, { status: 429 });
  }

  let profileId: 'fernando' | 'eric' = 'fernando';
  let pin = '';
  let mode: 'login' | 'setup' = 'login';
  try {
    const body = await req.json();
    const rawProf = String(body?.profile ?? '').trim().toLowerCase();
    if (rawProf === 'eric' || rawProf === 'manager') profileId = 'eric';
    else profileId = 'fernando';
    pin = String(body?.pin ?? body?.password ?? '').trim();
    if (body?.mode === 'setup') mode = 'setup';
  } catch {}

  if (!isValidPin(pin)) {
    return NextResponse.json({ ok: false, error: 'Ingresa un PIN de 4 números.' }, { status: 400 });
  }

  const profile = STAFF_PROFILES[profileId];

  // Primer ingreso: crear PIN si todavía no existe
  if (mode === 'setup') {
    const created = await setupInitialPin(profileId, pin);
    if (!created.ok) {
      return NextResponse.json({ ok: false, error: created.error }, { status: 409 });
    }
    clearFailures(ip);
    const res = NextResponse.json({
      ok: true,
      created: true,
      session: { role: profile.role, user: profile.id, name: profile.name, title: profile.title },
    });
    setSessionSlot(req, res, 'a', createSessionToken(profile), ADMIN_COOKIE, SESSION_HOURS * 60 * 60, 'lax');
    return res;
  }

  // Ingreso normal: verificar hash del PIN
  const valid = await verifyProfilePin(profileId, pin);
  if (!valid) {
    registerFailure(ip);
    await new Promise((r) => setTimeout(r, 450));
    return NextResponse.json({ ok: false, error: 'PIN incorrecto.' }, { status: 401 });
  }

  clearFailures(ip);
  const res = NextResponse.json({
    ok: true,
    session: { role: profile.role, user: profile.id, name: profile.name, title: profile.title },
  });
  setSessionSlot(req, res, 'a', createSessionToken(profile), ADMIN_COOKIE, SESSION_HOURS * 60 * 60, 'lax');
  return res;
}

/**
 * DELETE /api/admin/login
 * - Normal: cierra sesión.
 * - `?reset=eric` (solo ADMIN): borra el PIN de Eric para que vuelva a crear uno.
 */
export async function DELETE(req: NextRequest) {
  const resetTarget = req.nextUrl.searchParams.get('reset');
  if (resetTarget === 'eric' || resetTarget === 'fernando') {
    const session = getAdminSession(req);
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ ok: false }, { status: 403 });
    }
    const db = getAdminDb();
    if (!db) return NextResponse.json({ ok: false }, { status: 503 });
    await db
      .collection('system_config')
      .doc(PINS_DOC_PATH)
      .set({ [resetTarget]: FieldValue.delete() }, { merge: true });
    return NextResponse.json({ ok: true, reset: resetTarget });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionSlot(req, res, 'a', ADMIN_COOKIE);
  return res;
}
