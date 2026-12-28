import 'server-only';
import crypto from 'node:crypto';
import * as webpushNs from 'web-push';

// web-push es CommonJS: según el empaquetador llega como `default` o como el módulo mismo
const wpMod: any = webpushNs;
const webpush = (typeof wpMod.setVapidDetails === 'function' ? wpMod : wpMod['default']) as typeof import('web-push');
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, getAdminMessaging } from '@/lib/firebaseAdmin';

/**
 * Avisos push (llegan con la app cerrada). Las llaves VAPID se derivan de un secreto del servidor
 * que ya existe, así no hace falta configurar nada nuevo: misma llave siempre, sin guardarla en ningún lado.
 */
let cached: { publicKey: string; privateKey: string } | null = null;
function vapid() {
  if (cached) return cached;
  const secret = process.env.FIREBASE_SERVICE_ACCOUNT_B64 || process.env.ADMIN_SESSION_SECRET || '';
  if (!secret) return null;
  const priv = crypto.createHmac('sha256', secret).update('llamago-vapid-v1').digest();
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(priv);
  cached = { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: priv.toString('base64url') };
  return cached;
}

export const pushPublicKey = () => vapid()?.publicKey ?? null;

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
  pushType?: string;
  dataOnly?: boolean;
  extraData?: Record<string, string>;
}
export interface StoredSub { endpoint: string; keys: { p256dh: string; auth: string }; at: number }
export interface StoredFcm { token: string; platform?: string; at: number }

export const subId = (endpoint: string) => crypto.createHash('sha1').update(endpoint).digest('hex').slice(0, 20);

/** Manda el aviso a todos los teléfonos registrados de cada usuario (Web Push + FCM Android nativo). Nunca lanza error. */
export async function sendPush(uids: string[], payload: PushPayload): Promise<number> {
  const keys = vapid();
  const db = getAdminDb();
  const messaging = getAdminMessaging();
  const targets = [...new Set(uids.filter(Boolean))].slice(0, 80);
  if (!db || !targets.length) return 0;
  if (keys) webpush.setVapidDetails('https://llamago-bo.web.app', keys.publicKey, keys.privateKey);
  const body = JSON.stringify({ icon: '/icon-192.png', badge: '/icon-192.png', url: '/', ...payload });
  let sent = 0;
  try {
    const docs = await db.getAll(...targets.map((u) => db.collection('push_subscriptions').doc(u)));

    // 1. Web Push (Chrome / Safari PWA)
    const webJobs = keys
      ? docs.flatMap((d) => {
          const subs = (d.data()?.subs || {}) as Record<string, StoredSub>;
          return Object.entries(subs).map(async ([id, s]) => {
            try {
              await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, {
                TTL: payload.urgent ? 120 : 900,
                urgency: 'high',
                timeout: 6000,
              });
              sent++;
            } catch (e: any) {
              if (e?.statusCode === 404 || e?.statusCode === 410) {
                await d.ref.update({ [`subs.${id}`]: FieldValue.delete() }).catch(() => {});
              }
            }
          });
        })
      : [];

    // 2. FCM nativo de alta prioridad (APK Android Flutter — despierta aunque la pantalla esté apagada)
    const fcmEntries: { ref: FirebaseFirestore.DocumentReference; id: string; token: string }[] = [];
    for (const d of docs) {
      const fcms = (d.data()?.fcmTokens || {}) as Record<string, StoredFcm>;
      for (const [id, f] of Object.entries(fcms)) {
        if (f?.token) fcmEntries.push({ ref: d.ref, id, token: f.token });
      }
    }

    const resolvedType =
      payload.pushType ||
      (payload.tag?.startsWith('del-')
        ? 'delivery_new'
        : payload.tag?.startsWith('ride-')
          ? 'ride_new'
          : 'general');

    const fcmJob =
      messaging && fcmEntries.length > 0
        ? messaging
            .sendEachForMulticast({
              tokens: fcmEntries.map((e) => e.token),
              ...(payload.dataOnly ? {} : { notification: { title: payload.title, body: payload.body } }),
              data: {
                title: payload.title,
                body: payload.body,
                url: payload.url || '/',
                tag: payload.tag || '',
                urgent: payload.urgent ? '1' : '0',
                type: resolvedType,
                ...(payload.extraData || {}),
              },
              android: {
                priority: 'high',
                ttl: payload.urgent || payload.dataOnly ? 120_000 : 900_000,
                ...(payload.dataOnly
                  ? {}
                  : {
                      notification: {
                        channelId:
                          payload.pushType === 'ride_call'
                            ? 'llamago_calls_v1'
                            : payload.urgent
                              ? 'llamago_rides_chime_v2'
                              : 'llamago_wallet_v1',
                        sound: 'default',
                        priority: payload.urgent || payload.pushType === 'ride_call' ? 'max' : 'high',
                        visibility: 'public',
                      },
                    }),
              },
            })
            .then(async (res) => {
              sent += res.successCount;
              const cleanups: Promise<unknown>[] = [];
              res.responses.forEach((r, idx) => {
                const code = r.error?.code || '';
                if (!r.success && (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token'))) {
                  const entry = fcmEntries[idx];
                  cleanups.push(entry.ref.update({ [`fcmTokens.${entry.id}`]: FieldValue.delete() }).catch(() => {}));
                }
              });
              if (cleanups.length) await Promise.allSettled(cleanups);
            })
            .catch((e) => console.warn('FCM sendEachForMulticast error:', e))
        : Promise.resolve();

    await Promise.allSettled([...webJobs, fcmJob]);
  } catch (e) {
    console.warn('Push: no se pudo enviar', e);
  }
  return sent;
}

/** Conductores con avisos activados (Web Push o FCM Android nativo). */
export async function driverUids(vehicle?: string): Promise<string[]> {
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db.collection('users').where('role', '==', 'DRIVER').limit(300).get();
  const ids = snap.docs
    .filter((d) => !vehicle || !d.data().vehicleType || d.data().vehicleType === vehicle)
    .map((d) => d.id);
  if (!ids.length) return [];
  const subs = await db.getAll(...ids.map((u) => db.collection('push_subscriptions').doc(u)));
  return subs
    .filter((s) => {
      if (!s.exists) return false;
      const data = s.data();
      return Object.keys(data?.subs || {}).length > 0 || Object.keys(data?.fcmTokens || {}).length > 0;
    })
    .map((s) => s.id)
    .slice(0, 80);
}
