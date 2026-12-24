import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE,
  SESSION_HOURS,
  STAFF_PROFILES,
  adminAuthConfigured,
  authenticateStaff,
  clearFailures,
  createSessionToken,
  getAdminSession,
  managerAuthConfigured,
  rateLimited,
  registerFailure,
} from '@/lib/adminAuth';
import { clearSessionSlot, setSessionSlot } from '@/lib/sessionCookie';

export const dynamic = 'force-dynamic';

const clientIp = (req: NextRequest) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';

/**
 * GET /api/admin/login
 * Devuelve el estado de la sesión actual + perfiles disponibles para el selector de login.
 */
export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  return NextResponse.json({
    ok: session !== null,
    configured: adminAuthConfigured(),
    managerConfigured: managerAuthConfigured(),
    profiles: [
      { ...STAFF_PROFILES.fernando, enabled: adminAuthConfigured() },
      { ...STAFF_PROFILES.eric, enabled: managerAuthConfigured() },
    ],
    session: session
      ? { role: session.role, user: session.user, name: session.name, title: session.title, exp: session.exp }
      : null,
  });
}

/**
 * POST /api/admin/login
 * Body: `{ profile?: 'fernando' | 'eric', password: string }`
 */
export async function POST(req: NextRequest) {
  if (!adminAuthConfigured()) {
    return NextResponse.json({ ok: false, error: 'El panel aún no está configurado en el servidor.' }, { status: 503 });
  }
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    return NextResponse.json({ ok: false, error: 'Demasiados intentos. Espera 10 minutos.' }, { status: 429 });
  }

  let password = '';
  let profile: string | undefined;
  try {
    const body = await req.json();
    password = String(body?.password ?? '');
    if (typeof body?.profile === 'string') profile = body.profile.trim().toLowerCase();
  } catch {}

  const matched = authenticateStaff(password, profile);
  if (!matched) {
    registerFailure(ip);
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ ok: false, error: 'Contraseña incorrecta.' }, { status: 401 });
  }

  clearFailures(ip);
  const res = NextResponse.json({
    ok: true,
    session: {
      role: matched.role,
      user: matched.id,
      name: matched.name,
      title: matched.title,
    },
  });
  setSessionSlot(req, res, 'a', createSessionToken(matched), ADMIN_COOKIE, SESSION_HOURS * 60 * 60, 'lax');
  return res;
}

export async function DELETE(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  clearSessionSlot(req, res, 'a', ADMIN_COOKIE);
  return res;
}
