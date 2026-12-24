import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getSessionSlot } from '@/lib/sessionCookie';

/**
 * Sesión y control de acceso (RBAC) del panel de administración.
 *
 * Perfiles fijos:
 *  - ADMIN   → Josué Fernando (acceso total al panel, BD, finanzas y configuración).
 *  - MANAGER → Eric (solo Resumen básico, WhatsApp en vivo, Redes Sociales y cola Play Store).
 *
 * Seguridad:
 *  - Las contraseñas viven solo en variables de entorno (`ADMIN_PANEL_PASSWORD` y
 *    `MANAGER_PANEL_PASSWORD`). No se modifican desde el cliente.
 *  - La sesión viaja en cookie httpOnly firmada con HMAC-SHA256 (`ADMIN_SESSION_SECRET`)
 *    dentro del slot `a=` de `__session` (compatible con Firebase Hosting).
 *  - El rol viaja dentro del payload firmado: el cliente nunca puede escalar privilegios.
 */

export const ADMIN_COOKIE = 'rg_admin';
export const SESSION_HOURS = 12;

export type AdminRole = 'ADMIN' | 'MANAGER';

export interface AdminProfileInfo {
  id: 'fernando' | 'eric';
  role: AdminRole;
  name: string;
  title: string;
}

export const STAFF_PROFILES: Record<AdminProfileInfo['id'], AdminProfileInfo> = {
  fernando: {
    id: 'fernando',
    role: 'ADMIN',
    name: 'Josué Fernando',
    title: 'Administrador',
  },
  eric: {
    id: 'eric',
    role: 'MANAGER',
    name: 'Eric',
    title: 'Manager de redes sociales y asesor',
  },
};

export interface AdminSession {
  role: AdminRole;
  user: AdminProfileInfo['id'];
  name: string;
  title: string;
  exp: number;
}

const getAdminPassword = () => process.env.ADMIN_PANEL_PASSWORD || '';
const getManagerPassword = () => process.env.MANAGER_PANEL_PASSWORD || '';
const getSecret = () => process.env.ADMIN_SESSION_SECRET || '';

export const adminAuthConfigured = () => getAdminPassword().length >= 8 && getSecret().length >= 32;
export const managerAuthConfigured = () => getManagerPassword().length >= 8 && getSecret().length >= 32;

const sha = (text: string) => createHash('sha256').update(text).digest();

function safeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  return timingSafeEqual(sha(String(a)), sha(String(b)));
}

/** Compatibilidad: valida contraseña del Admin principal. */
export function checkPassword(input: string): boolean {
  if (!adminAuthConfigured()) return false;
  return safeCompare(input, getAdminPassword());
}

/** Valida contraseña para un perfil explícito (`fernando` | `eric`) o autodetecta si se omite. */
export function authenticateStaff(
  password: string,
  profileId?: string | null,
): AdminProfileInfo | null {
  if (!adminAuthConfigured()) return null;
  const cleanPass = String(password || '');
  if (!cleanPass) return null;

  if (profileId === 'fernando' || profileId === 'admin') {
    return safeCompare(cleanPass, getAdminPassword()) ? STAFF_PROFILES.fernando : null;
  }
  if (profileId === 'eric' || profileId === 'manager') {
    if (!managerAuthConfigured()) return null;
    return safeCompare(cleanPass, getManagerPassword()) ? STAFF_PROFILES.eric : null;
  }

  // Sin perfil explícito: autodetecta (prioriza Admin si por error compartieran clave)
  if (safeCompare(cleanPass, getAdminPassword())) return STAFF_PROFILES.fernando;
  if (managerAuthConfigured() && safeCompare(cleanPass, getManagerPassword())) return STAFF_PROFILES.eric;
  return null;
}

const sign = (payload: string) =>
  createHmac('sha256', getSecret()).update(payload).digest('base64url');

/**
 * Crea un token firmado con rol y perfil.
 * Formato v2: `v2.<base64url(JSON)>.<hmac>`
 */
export function createSessionToken(profile: AdminProfileInfo = STAFF_PROFILES.fernando): string {
  const exp = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const payloadObj: AdminSession = {
    role: profile.role,
    user: profile.id,
    name: profile.name,
    title: profile.title,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const payload = `v2.${encoded}`;
  return `${payload}.${sign(payload)}`;
}

/** Decodifica y verifica firma + vencimiento. Acepta también tokens legacy `<exp>.<sig>` como ADMIN. */
export function parseSessionToken(token: string | undefined | null): AdminSession | null {
  if (!token || !adminAuthConfigured()) return null;

  // Formato v2: v2.<encoded>.<sig>
  if (token.startsWith('v2.')) {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = `${parts[0]}.${parts[1]}`;
    const signature = parts[2];
    const expected = sign(payload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Partial<AdminSession>;
      if (
        (parsed.role !== 'ADMIN' && parsed.role !== 'MANAGER') ||
        (parsed.user !== 'fernando' && parsed.user !== 'eric') ||
        typeof parsed.exp !== 'number' ||
        parsed.exp <= Date.now()
      ) {
        return null;
      }
      const base = STAFF_PROFILES[parsed.user];
      return {
        role: parsed.role,
        user: parsed.user,
        name: base.name,
        title: base.title,
        exp: parsed.exp,
      };
    } catch {
      return null;
    }
  }

  // Formato legacy (<exp>.<sig>) → sigue funcionando para sesiones ADMIN previas
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  return {
    role: 'ADMIN',
    user: 'fernando',
    name: STAFF_PROFILES.fernando.name,
    title: STAFF_PROFILES.fernando.title,
    exp,
  };
}

export function verifySessionToken(token: string | undefined | null): boolean {
  return parseSessionToken(token) !== null;
}

/** Obtiene la sesión verificada desde la petición (o null si no hay / expiró). */
export function getAdminSession(req: NextRequest): AdminSession | null {
  return parseSessionToken(getSessionSlot(req, 'a', ADMIN_COOKIE));
}

/**
 * SOLO Administrador (Josué Fernando).
 * Todas las rutas sensibles existentes (`/api/admin/stream`, `fares`, `cleanup`, `rewards`,
 * `verification`, `delivery`, `errors`, etc.) llaman a esta función → Eric queda bloqueado
 * automáticamente con 401/403.
 */
export const isAdminRequest = (req: NextRequest): boolean => getAdminSession(req)?.role === 'ADMIN';

/** Permite tanto Admin (Fernando) como Manager (Eric) en las rutas explícitamente autorizadas. */
export const isStaffRequest = (req: NextRequest): boolean => getAdminSession(req) !== null;

/** Devuelve código HTTP correcto cuando falta permiso en rutas exclusivas de Admin. */
export function adminDenyStatus(req: NextRequest): 401 | 403 {
  return getAdminSession(req) ? 403 : 401;
}

// ── Freno a los intentos de contraseña (por IP, en memoria de cada instancia) ──
const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

export function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) return false;
  return entry.count >= MAX_ATTEMPTS;
}
export function registerFailure(ip: string) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}
export function clearFailures(ip: string) {
  attempts.delete(ip);
}
