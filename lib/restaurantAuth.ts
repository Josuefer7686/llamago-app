import 'server-only';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getSessionSlot } from '@/lib/sessionCookie';
import { DEMO_ACCOUNT_ID, DEMO_PHONE, DEMO_RESTAURANT_ID, isDemoReviewerSession } from '@/lib/restaurantDemo';

/**
 * Cuentas de negocios (restaurantes, tiendas…). No usan Firebase Auth para no mezclarse con
 * la sesión de la app de pasajeros/conductores: teléfono + contraseña, guardados solo en el servidor
 * (`restaurant_accounts`, sin reglas para clientes) y una cookie httpOnly firmada.
 */
export const REST_COOKIE = 'rg_rest';
const SESSION_DAYS = 60;
const SECRET = process.env.ADMIN_SESSION_SECRET || '';

export const restAuthConfigured = () => SECRET.length >= 32;

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 32).toString('hex') };
}
export function checkPassword(password: string, salt: string, hash: string): boolean {
  try {
    const a = Buffer.from(scryptSync(password, salt, 32).toString('hex'));
    const b = Buffer.from(hash);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch { return false; }
}

const sign = (payload: string) => createHmac('sha256', SECRET).update(payload).digest('base64url');

export function createRestToken(accountId: string): string {
  const payload = `${accountId}.${Date.now() + SESSION_DAYS * 86400000}`;
  return `${payload}.${sign(payload)}`;
}
export const REST_COOKIE_MAX_AGE = SESSION_DAYS * 86400;

function verifyRestToken(token?: string | null): string | null {
  if (!token || !restAuthConfigured()) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(sign(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return Number(parts[1]) > Date.now() ? parts[0] : null;
}

export interface RestSession { accountId: string; restaurantId: string; phone: string; ownerName: string }

/** La cuenta que hace la llamada (según su cookie), o null. */
export async function getRestSession(req: NextRequest): Promise<RestSession | null> {
  const accountId = verifyRestToken(getSessionSlot(req, 'r', REST_COOKIE));
  if (!accountId) return null;
  if (isDemoReviewerSession(accountId)) {
    return {
      accountId: DEMO_ACCOUNT_ID,
      restaurantId: DEMO_RESTAURANT_ID,
      phone: DEMO_PHONE,
      ownerName: 'Revisor Google Play',
    };
  }
  const db = getAdminDb();
  if (!db) return null;
  const snap = await db.collection('restaurant_accounts').doc(accountId).get();
  const d = snap.data();
  if (!d) return null;
  return { accountId, restaurantId: String(d.restaurantId), phone: String(d.phone), ownerName: String(d.ownerName || '') };
}

// Freno a intentos repetidos (por IP, en memoria de cada instancia)
const tries = new Map<string, { n: number; reset: number }>();
export function tooManyTries(ip: string, max = 8): boolean {
  const e = tries.get(ip);
  return !!e && e.reset > Date.now() && e.n >= max;
}
export function countTry(ip: string) {
  const e = tries.get(ip);
  if (!e || e.reset < Date.now()) tries.set(ip, { n: 1, reset: Date.now() + 10 * 60 * 1000 });
  else e.n += 1;
}
