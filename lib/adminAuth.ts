import 'server-only';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getSessionSlot } from '@/lib/sessionCookie';

/**
 * Sesión, control de acceso (RBAC) y PIN numérico de 4 dígitos para el panel.
 *
 * Perfiles fijos:
 *  - ADMIN   → Josué Fernando (acceso total).
 *  - MANAGER → Eric (solo Resumen básico, WhatsApp en vivo y Redes Sociales).
 *
 * PIN de 4 dígitos:
 *  - Vive únicamente como hash `scrypt` con salt aleatorio en `system_config/panel_pins`
 *    (colección solo-servidor). Nunca se guarda en texto plano ni en el repo.
 *  - Si un perfil aún no tiene PIN, el login lo detecta (`hasPin: false`) y permite
 *    crearlo en la pantalla de bienvenida.
 */

export const ADMIN_COOKIE = 'rg_admin';
export const SESSION_HOURS = 12;
export const PINS_DOC_PATH = 'panel_pins';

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
    title: 'Manager y Asesor',
  },
};

export interface AdminSession {
  role: AdminRole;
  user: AdminProfileInfo['id'];
  name: string;
  title: string;
  exp: number;
}

const getSecret = () => process.env.ADMIN_SESSION_SECRET || '';

export const adminAuthConfigured = () => getSecret().length >= 32;
export const isValidPin = (pin: string) => /^\d{4}$/.test(String(pin || ''));

function hashPin(pin: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || randomBytes(16).toString('hex');
  const hash = scryptSync(String(pin), salt, 32).toString('hex');
  return { salt, hash };
}

function verifyPinHash(pin: string, salt: string, storedHash: string): boolean {
  if (!salt || !storedHash || !isValidPin(pin)) return false;
  const computed = scryptSync(String(pin), salt, 32);
  const stored = Buffer.from(storedHash, 'hex');
  return computed.length === stored.length && timingSafeEqual(computed, stored);
}

export async function getPinsStatus(): Promise<Record<AdminProfileInfo['id'], boolean>> {
  const db = getAdminDb();
  if (!db) return { fernando: false, eric: false };
  const snap = await db.collection('system_config').doc(PINS_DOC_PATH).get().catch(() => null);
  const data = snap?.data() || {};
  return {
    fernando: Boolean(data.fernando?.hash && data.fernando?.salt),
    eric: Boolean(data.eric?.hash && data.eric?.salt),
  };
}

/**
 * Crea el PIN inicial de un perfil (SOLO si aún no tiene PIN configurado).
 * Usa transacción para evitar que dos peticiones lo sobrescriban al mismo tiempo.
 */
export async function setupInitialPin(
  profileId: AdminProfileInfo['id'],
  pin: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isValidPin(pin)) return { ok: false, error: 'El PIN debe ser de 4 números.' };
  const db = getAdminDb();
  if (!db) return { ok: false, error: 'Base de datos no disponible.' };

  const ref = db.collection('system_config').doc(PINS_DOC_PATH);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.data()?.[profileId];
    if (existing?.hash && existing?.salt) {
      return { ok: false, error: 'Este perfil ya tiene un PIN creado.' };
    }
    const { salt, hash } = hashPin(pin);
    tx.set(
      ref,
      {
        [profileId]: { salt, hash, createdAtMs: Date.now() },
      },
      { merge: true },
    );
    return { ok: true };
  });
  return result;
}

/** Verifica el PIN de un perfil específico. */
export async function verifyProfilePin(
  profileId: AdminProfileInfo['id'],
  pin: string,
): Promise<boolean> {
  if (!isValidPin(pin)) return false;
  const db = getAdminDb();
  if (!db) return false;
  const snap = await db.collection('system_config').doc(PINS_DOC_PATH).get().catch(() => null);
  const entry = snap?.data()?.[profileId];
  if (!entry?.salt || !entry?.hash) return false;
  return verifyPinHash(pin, String(entry.salt), String(entry.hash));
}

const sign = (payload: string) =>
  createHmac('sha256', getSecret()).update(payload).digest('base64url');

/**
 * Crea un token firmado con rol y perfil (`v2.<base64url(JSON)>.<hmac>`).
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

export function parseSessionToken(token: string | undefined | null): AdminSession | null {
  if (!token || !adminAuthConfigured()) return null;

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

  return null;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  return parseSessionToken(token) !== null;
}

export function getAdminSession(req: NextRequest): AdminSession | null {
  return parseSessionToken(getSessionSlot(req, 'a', ADMIN_COOKIE));
}

export const isAdminRequest = (req: NextRequest): boolean => getAdminSession(req)?.role === 'ADMIN';
export const isStaffRequest = (req: NextRequest): boolean => getAdminSession(req) !== null;
export function adminDenyStatus(req: NextRequest): 401 | 403 {
  return getAdminSession(req) ? 403 : 401;
}

// ── Freno a los intentos de PIN (por IP, en memoria de cada instancia) ──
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
