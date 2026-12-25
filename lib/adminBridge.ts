/**
 * Contrato puro de navegación, permisos y puente nativo (Web ↔ Flutter Android).
 * SIN interfaz gráfica: la UI futura consume estas funciones y constantes.
 */

export type ClientRole = 'ADMIN' | 'MANAGER';

export type ManagerSection = 'overview' | 'whatsapp' | 'ridechats' | 'social';

export const MANAGER_ALLOWED_SECTIONS: readonly ManagerSection[] = ['overview', 'whatsapp', 'ridechats', 'social'];

/** Determina si un perfil puede abrir una sección dada del panel `/admin`. */
export function canAccessSection(role: ClientRole, sectionId: string): boolean {
  if (role === 'ADMIN') return true;
  return (MANAGER_ALLOWED_SECTIONS as readonly string[]).includes(sectionId);
}

/** Resuelve la sección segura al leer el hash de la URL o al cambiar de vista. */
export function resolveSafeSection(role: ClientRole, requestedSection: string): string {
  const clean = requestedSection.replace(/^#/, '').split('?')[0].trim();
  if (!clean) return role === 'MANAGER' ? 'whatsapp' : 'overview';
  if (canAccessSection(role, clean)) return clean;
  return role === 'MANAGER' ? 'whatsapp' : 'overview';
}

/**
 * Puente JS hacia `llamago_admin_flutter`:
 * - La APK inyecta `window.LlamaGoAdminBridge.postMessage(json)`.
 * - Al iniciar sesión, el panel avisa `{ type: 'SESSION_READY', role, user }` para que Flutter
 *   envíe su token FCM a `POST /api/admin/push-token`.
 * - Al cerrar sesión, avisa `{ type: 'SESSION_LOGOUT' }` para desvincular el token FCM.
 */
declare global {
  interface Window {
    LlamaGoAdminBridge?: {
      postMessage: (message: string) => void;
    };
    __llamagoOpenWhatsAppChat?: (phone: string) => void;
    __llamagoNavigate?: (hash: string) => void;
  }
}

export function notifyNativeSessionReady(role: ClientRole, user: string) {
  if (typeof window === 'undefined') return;
  try {
    window.LlamaGoAdminBridge?.postMessage(
      JSON.stringify({ type: 'SESSION_READY', role, user }),
    );
  } catch {}
}

export function notifyNativeSessionLogout() {
  if (typeof window === 'undefined') return;
  try {
    window.LlamaGoAdminBridge?.postMessage(JSON.stringify({ type: 'SESSION_LOGOUT' }));
  } catch {}
}

/**
 * Helper cliente reutilizable para las acciones del panel (login, resumen, WhatsApp,
 * Play Console queue, redes sociales). Listo para conectar a tu futura interfaz.
 */
export const adminApi = {
  async getSession() {
    const r = await fetch('/api/admin/login', { cache: 'no-store' });
    return r.json();
  },
  async login(profile: 'fernando' | 'eric', pin: string, mode: 'login' | 'setup' = 'login') {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, pin, mode }),
    });
    const j = await r.json();
    if (r.ok && j.ok && j.session) {
      notifyNativeSessionReady(j.session.role, j.session.user);
    }
    return { status: r.status, ...j };
  },
  async logout() {
    notifyNativeSessionLogout();
    const r = await fetch('/api/admin/login', { method: 'DELETE' });
    return r.json();
  },
  async getBasicOverview() {
    const r = await fetch('/api/admin/overview-basic', { cache: 'no-store' });
    return { status: r.status, ...(await r.json()) };
  },
  async queuePlayGmail(email: string, name?: string, phone?: string) {
    const r = await fetch('/api/admin/play-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_gmail', email, name, phone }),
    });
    return { status: r.status, ...(await r.json()) };
  },
  async getSocial() {
    const r = await fetch('/api/admin/social', { cache: 'no-store' });
    return { status: r.status, ...(await r.json()) };
  },
  async postSocial(payload: Record<string, unknown>) {
    const r = await fetch('/api/admin/social', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { status: r.status, ...(await r.json()) };
  },
};
