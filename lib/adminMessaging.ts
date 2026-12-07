import 'server-only';
import type { Firestore } from 'firebase-admin/firestore';
import { sendPush, type PushPayload } from './push';

/** De una lista de personas, las que tienen avisos push activados en Web o en la APK nativa (FCM). */
export async function withPush(db: Firestore, uids: string[]): Promise<string[]> {
  const ids = [...new Set(uids.filter(Boolean))];
  const out: string[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const docs = await db.getAll(...ids.slice(i, i + 200).map((u) => db.collection('push_subscriptions').doc(u)));
    for (const d of docs) {
      if (!d.exists) continue;
      const data = d.data();
      const hasWeb = Object.keys(data?.subs || {}).length > 0;
      const hasFcm = Object.keys(data?.fcmTokens || {}).length > 0;
      if (hasWeb || hasFcm) out.push(d.id);
    }
  }
  return out;
}

/** Manda el aviso a todos (de 80 en 80) y cuenta a cuántos teléfonos llegó. */
export async function pushMany(uids: string[], payload: PushPayload): Promise<number> {
  let sent = 0;
  for (let i = 0; i < uids.length; i += 80) sent += await sendPush(uids.slice(i, i + 80), payload);
  return sent;
}
