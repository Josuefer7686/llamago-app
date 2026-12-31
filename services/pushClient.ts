import { auth } from '@/lib/firebase';

/** Avisos push del teléfono (llegan con la app cerrada). Todo falla en silencio: nunca debe romper la app. */

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

async function token() {
  return (await auth.currentUser?.getIdToken()) ?? null;
}

async function register(): Promise<boolean> {
  const t = await token();
  if (!t) return false;
  const reg = await navigator.serviceWorker.ready;
  const { key } = await fetch('/api/push/key').then((r) => r.json());
  if (!key) return false;
  const wanted = b64ToBytes(key);
  let sub = await reg.pushManager.getSubscription();
  const same = sub && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).join() === wanted.join();
  if (sub && !same) { await sub.unsubscribe().catch(() => {}); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return res.ok;
}

export const pushPermission = (): NotificationPermission | 'unsupported' => (supported() ? Notification.permission : 'unsupported');

/** Consulta real de permisos push (incluyendo permiso nativo Android/iOS en Capacitor). */
export async function checkPushPermissionAsync(): Promise<NotificationPermission | 'unsupported'> {
  const push = getCapacitorPush();
  if (push) {
    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      if (ua.includes('LlamaGOApp/2.0')) return 'granted';
      const perm = await push.checkPermissions();
      if (perm.receive === 'granted') return 'granted';
      if (perm.receive === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'default';
    }
  }
  return pushPermission();
}

export type PushEnableResult = {
  ok: boolean;
  reason: 'granted' | 'denied' | 'ios_browser' | 'unsupported' | 'failed';
};

const isIosBrowser = () => {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = (navigator as any).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return ios && !standalone;
};

interface CapacitorPushPlugin {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  addListener: (
    eventName: 'registration' | 'registrationError',
    cb: (data: { value?: string; error?: unknown }) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

function getCapacitorPush(): CapacitorPushPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { PushNotifications?: CapacitorPushPlugin } };
  }).Capacitor;
  if (!cap?.isNativePlatform?.() || !cap.Plugins?.PushNotifications) return null;
  return cap.Plugins.PushNotifications;
}

let nativePushListenerAttached = false;

async function registerNativeFcm(requestIfNeeded: boolean): Promise<PushEnableResult> {
  const push = getCapacitorPush();
  if (!push) return { ok: false, reason: 'unsupported' };

  try {
    // En la build 30 (2.1.2, UA "LlamaGOApp/2.0"), R8 ofuscó @CapacitorPlugin y checkPermissions()
    // lanza NPE en Android 13+. En esa build omitimos checkPermissions/requestPermissions y
    // llamamos directo a register() para evitar el crash al instante sin esperar actualización.
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isBrokenR8Build = ua.includes('LlamaGOApp/2.0');

    if (!isBrokenR8Build) {
      let perm = await push.checkPermissions();
      if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
        if (!requestIfNeeded) return { ok: false, reason: 'denied' };
        perm = await push.requestPermissions();
      }
      if (perm.receive !== 'granted') return { ok: false, reason: 'denied' };
    }

    if (!nativePushListenerAttached) {
      nativePushListenerAttached = true;
      await push.addListener('registration', async (ev) => {
        const fcmToken = ev?.value;
        if (!fcmToken) return;
        const freshToken = await token();
        if (!freshToken) return;
        await fetch('/api/push/fcm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freshToken}` },
          body: JSON.stringify({ token: fcmToken, appVersion: '2.1.4', versionCode: 32 }),
        }).catch(() => {});
      });
    }

    await push.register();
    return { ok: true, reason: 'granted' };
  } catch (e) {
    console.warn('Native FCM push error:', e);
    return { ok: false, reason: 'failed' };
  }
}

/** Pide permiso (si falta), registra este teléfono y devuelve el motivo exacto si no se pudo. */
export async function enablePushDetailed(): Promise<PushEnableResult> {
  try {
    if (getCapacitorPush()) {
      return await registerNativeFcm(true);
    }
    if (isIosBrowser()) return { ok: false, reason: 'ios_browser' };
    if (!supported()) return { ok: false, reason: 'unsupported' };
    if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return { ok: false, reason: 'denied' };
    const ok = await register();
    return ok ? { ok: true, reason: 'granted' } : { ok: false, reason: 'failed' };
  } catch (e) {
    console.warn('Push: no se pudo activar', e);
    return { ok: false, reason: 'failed' };
  }
}

/** Pide permiso (si falta) y registra este teléfono. Llamar desde un toque del usuario. */
export async function enablePush(): Promise<boolean> {
  const res = await enablePushDetailed();
  return res.ok;
}

const ONLINE_NOTIF_TAG = 'llamago-driver-online';

/** Muestra una notificación fija silenciosa en la barra superior indicando que el conductor sigue conectado. */
export async function showDriverOnlineNotification(): Promise<void> {
  try {
    if (!supported() || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.getNotifications({ tag: ONLINE_NOTIF_TAG });
    if (existing.length > 0) return; // ya está arriba, no volver a parpadear
    await reg.showNotification('🟢 LlamaGO · Estás conectado', {
      body: 'Esperando pasajeros en segundo plano. Te avisaremos al instante si entra un viaje.',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: ONLINE_NOTIF_TAG,
      silent: true,
      requireInteraction: true,
      data: { url: '/' },
      actions: [
        { action: 'open', title: 'Abrir app' },
        { action: 'offline', title: 'Desconectar' },
      ],
    } as NotificationOptions);
  } catch { /* sin notificación persistente */ }
}

/** Quita la notificación fija de "Estás conectado" cuando el conductor se desconecta. */
export async function clearDriverOnlineNotification(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.ready;
    const list = await reg.getNotifications({ tag: ONLINE_NOTIF_TAG });
    list.forEach((n) => n.close());
  } catch { /* ok */ }
}

/** Si ya hay permiso, vuelve a registrar el teléfono (por si cambió la llave o se renovó). */
export async function syncPush(): Promise<void> {
  try {
    if (getCapacitorPush()) {
      await registerNativeFcm(false);
      return;
    }
    if (supported() && Notification.permission === 'granted') await register();
  } catch { /* sin push */ }
}

/** Avisa al servidor que pasó algo (nuevo viaje, cambio de estado, mensaje o llamada) para que mande el push a la otra persona. */
export function pushEvent(event: 'ride_new' | 'ride_wave' | 'ride_boost' | 'ride_update' | 'ride_chat' | 'delivery_chat' | 'ride_call', id: string, messageId?: string) {
  (async () => {
    const t = await token();
    if (!t) return;
    await fetch('/api/push/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ event, id, messageId }),
      keepalive: true,
    });
  })().catch(() => {});
}

const PROMO_KEY = 'llamago-promos-v1';
export const getPromoPref = (): boolean => { try { return localStorage.getItem(PROMO_KEY) !== 'off'; } catch { return true; } };
/** Activa o apaga los avisos de ofertas de restaurantes (máx. 3 por semana). */
export async function setPromoPref(on: boolean): Promise<void> {
  try { localStorage.setItem(PROMO_KEY, on ? 'on' : 'off'); } catch { /* ok */ }
  try {
    const t = await token();
    if (!t) return;
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ action: 'prefs', promos: on }),
    });
  } catch { /* se reintenta al volver a tocar */ }
}
