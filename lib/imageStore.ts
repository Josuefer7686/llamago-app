import 'server-only';
import type { Firestore } from 'firebase-admin/firestore';
import { imageUrl } from '@/lib/business';

/**
 * Fotos de los negocios. Se guardan como documentos (`restaurant_images/{clave}`, ≤ ~300 KB cada una)
 * y se sirven por `/api/img/{clave}?v=…` con caché larga. Así los documentos del restaurante y del
 * producto quedan livianos (la app los descarga todos) y la foto solo se baja cuando se ve.
 */
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,/;
export const MAX_IMAGE_CHARS = 420_000;

export const validImage = (v: unknown): v is string => typeof v === 'string' && DATA_URL.test(v) && v.length <= MAX_IMAGE_CHARS;

/** Guarda la foto y devuelve el enlace nuevo (con versión). */
export async function saveImage(db: Firestore, key: string, restaurantId: string, dataUrl: string): Promise<{ url: string; ts: number }> {
  const ts = Date.now();
  await db.collection('restaurant_images').doc(key).set({ restaurantId, data: dataUrl, ts });
  return { url: imageUrl(key, ts), ts };
}

export async function deleteImages(db: Firestore, keys: string[]) {
  const batch = db.batch();
  keys.forEach((k) => batch.delete(db.collection('restaurant_images').doc(k)));
  await batch.commit().catch(() => {});
}
