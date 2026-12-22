import type { NextRequest, NextResponse } from 'next/server';

/**
 * Firebase Hosting (`*.web.app`) elimina todas las cookies EXCEPTO `__session`
 * antes de reenviar la petición a Cloud Run.
 *
 * Guardamos aquí ambos tokens por separado (`a=<admin>|r=<rest>`) dentro de `__session`
 * para que `/admin` y `/restaurante` funcionen idéntico tanto en `llamago-bo.web.app`
 * como en `llamago.vercel.app`, sin que una sesión pise a la otra.
 */
export const SESSION_COOKIE = '__session';

type Slot = 'a' | 'r';

function parseSlots(raw?: string | null): Partial<Record<Slot, string>> {
  const out: Partial<Record<Slot, string>> = {};
  if (!raw) return out;
  for (const part of raw.split('|')) {
    const eq = part.indexOf('=');
    if (eq !== 1) continue;
    const key = part[0];
    const val = part.slice(2);
    if ((key === 'a' || key === 'r') && val) out[key] = val;
  }
  return out;
}

function serializeSlots(slots: Partial<Record<Slot, string>>): string {
  const parts: string[] = [];
  if (slots.a) parts.push(`a=${slots.a}`);
  if (slots.r) parts.push(`r=${slots.r}`);
  return parts.join('|');
}

export function getSessionSlot(req: NextRequest, slot: Slot, legacyCookie: string): string | undefined {
  const slots = parseSlots(req.cookies.get(SESSION_COOKIE)?.value);
  return slots[slot] ?? req.cookies.get(legacyCookie)?.value;
}

export function setSessionSlot(
  req: NextRequest,
  res: NextResponse,
  slot: Slot,
  token: string,
  legacyCookie: string,
  maxAge: number,
  sameSite: 'lax' | 'strict' = 'lax',
) {
  const slots = parseSlots(req.cookies.get(SESSION_COOKIE)?.value);
  slots[slot] = token;
  res.cookies.set(SESSION_COOKIE, serializeSlots(slots), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite,
    path: '/',
    maxAge,
  });
  // Limpia cookie antigua si existía (p. ej. usuarios que venían de Vercel)
  if (req.cookies.get(legacyCookie)) {
    res.cookies.set(legacyCookie, '', { httpOnly: true, path: '/', maxAge: 0 });
  }
}

export function clearSessionSlot(
  req: NextRequest,
  res: NextResponse,
  slot: Slot,
  legacyCookie: string,
) {
  const slots = parseSlots(req.cookies.get(SESSION_COOKIE)?.value);
  delete slots[slot];
  const nextVal = serializeSlots(slots);
  res.cookies.set(SESSION_COOKIE, nextVal, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: nextVal ? 60 * 86400 : 0,
  });
  res.cookies.set(legacyCookie, '', { httpOnly: true, path: '/', maxAge: 0 });
}
