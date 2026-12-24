import 'server-only';
import { createHash } from 'node:crypto';
import { getAdminDb, getAdminMessaging } from '@/lib/firebaseAdmin';
import type { AdminRole } from '@/lib/adminAuth';

export const ADMIN_PUSH_COLLECTION = 'admin_push_tokens';

export type TeamAlertKind =
  | 'human_escalation'
  | 'unanswered_urgent'
  | 'play_gmail'
  | 'social_milestone'
  | 'system';

export interface TeamPushPayload {
  title: string;
  body: string;
  phone?: string;
  route?: string;
  kind: TeamAlertKind;
  /** Si es true, usa el canal Android de alarma/llamada insistente (vibración y sonido largos). */
  urgent?: boolean;
  /** Roles destino (por defecto ambos: ADMIN y MANAGER). */
  roles?: AdminRole[];
}

export function hashPushToken(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 32);
}

/**
 * Envía una notificación push FCM de alta prioridad a los teléfonos Android registrados
 * en la app LlamaGO Panel (Fernando y/o Eric).
 */
export async function sendTeamPushAlert(payload: TeamPushPayload): Promise<{ sent: number; failed: number }> {
  const db = getAdminDb();
  const messaging = getAdminMessaging();
  if (!db || !messaging) return { sent: 0, failed: 0 };

  const allowedRoles = new Set<AdminRole>(payload.roles && payload.roles.length ? payload.roles : ['ADMIN', 'MANAGER']);
  const snap = await db.collection(ADMIN_PUSH_COLLECTION).get().catch(() => null);
  if (!snap || snap.empty) return { sent: 0, failed: 0 };

  const targets: { docId: string; token: string }[] = [];
  snap.forEach((doc) => {
    const d = doc.data() || {};
    const token = typeof d.token === 'string' ? d.token.trim() : '';
    const role = d.role as AdminRole;
    if (token.length >= 20 && allowedRoles.has(role)) {
      targets.push({ docId: doc.id, token });
    }
  });
  if (targets.length === 0) return { sent: 0, failed: 0 };

  const urgent = Boolean(payload.urgent);
  const channelId = urgent ? 'whatsapp_urgent_call' : 'whatsapp_escalations';

  let sent = 0;
  let failed = 0;

  await Promise.all(
    targets.map(async ({ docId, token }) => {
      try {
        await messaging.send({
          token,
          notification: {
            title: payload.title.slice(0, 120),
            body: payload.body.slice(0, 240),
          },
          data: {
            route: payload.route || '/admin#whatsapp',
            phone: String(payload.phone || ''),
            kind: payload.kind,
            urgent: urgent ? '1' : '0',
            channelId,
            sentAtMs: String(Date.now()),
          },
          android: {
            priority: 'high',
            ttl: urgent ? 120_000 : 3_600_000,
            notification: {
              channelId,
              priority: urgent ? 'max' : 'high',
              defaultSound: true,
              defaultVibrateTimings: !urgent,
              ...(urgent ? { vibrateTimingsMillis: [0, 800, 300, 800, 300, 1200] } : {}),
              tag: payload.phone ? `wa_${payload.phone}` : payload.kind,
            },
          },
        });
        sent += 1;
      } catch (err: any) {
        failed += 1;
        const code = String(err?.code || '');
        if (
          code.includes('registration-token-not-registered') ||
          code.includes('invalid-registration-token') ||
          code.includes('invalid-argument')
        ) {
          await db.collection(ADMIN_PUSH_COLLECTION).doc(docId).delete().catch(() => {});
        }
      }
    }),
  );

  return { sent, failed };
}
