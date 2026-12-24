import 'server-only';
import { getAdminDb } from '@/lib/firebaseAdmin';

/**
 * Recomendaciones automáticas de contenido para TikTok y Facebook.
 *
 * Alcance actual: SOLO Riberalta (Beni). Santa Cruz se agregará cuando el dueño lo indique.
 *
 * Política estricta de ahorro de cuota:
 *  - NO acepta preguntas ni prompts libres del usuario.
 *  - Se refresca como máximo 1 vez cada 72 horas (3 días) y se guarda en caché en
 *    `system_config/social_recommendations`.
 *  - Si aún no venció el cooldown de 72 h, devuelve la caché con 0 tokens gastados.
 */

export const RECOMMENDATIONS_TTL_MS = 72 * 60 * 60 * 1000; // 3 días

export interface SocialRecommendation {
  id: string;
  platform: 'tiktok' | 'facebook' | 'both';
  hook: string;
  caption: string;
  hashtags: string[];
  bestTime: string;
  format: 'video_corto' | 'carrusel' | 'imagen' | 'historia';
}

export interface CachedRecommendations {
  items: SocialRecommendation[];
  generatedAtMs: number;
  nextRefreshAtMs: number;
  source: 'curated' | 'ai_cached';
}

const CURATED_ROTATION: SocialRecommendation[][] = [
  [
    {
      id: 'rec-rbt-1',
      platform: 'tiktok',
      hook: '¿Pagas de más en mototaxi cuando llueve en Riberalta? 🌧️',
      caption: 'Con LlamaGO ves el precio claro antes de subirte. Pide tu mototaxi o taxi auto en segundos desde tu celular.',
      hashtags: ['#LlamaGO', '#Riberalta', '#Beni', '#Mototaxi'],
      bestTime: '18:30 (hora Bolivia)',
      format: 'video_corto',
    },
    {
      id: 'rec-fb-1',
      platform: 'facebook',
      hook: '🍔 ¿Hambre y sin ganas de salir? Delivery directo a tu puerta',
      caption: 'Pide comida, farmacia o mandados en Riberalta con LlamaGO. Seguimiento en vivo y entrega rápida.',
      hashtags: ['#LlamaGO', '#DeliveryRiberalta', '#BeniBolivia'],
      bestTime: '12:00 (hora Bolivia)',
      format: 'imagen',
    },
    {
      id: 'rec-drv-1',
      platform: 'both',
      hook: '🛵 Conductores de Riberalta: solo Bs 1 de comisión por viaje',
      caption: 'Mientras otras apps te quitan 20% o 30%, en LlamaGO te quedas con casi todo tu trabajo. Regístrate hoy.',
      hashtags: ['#LlamaGO', '#Riberalta', '#TrabajoBeni', '#Conductores'],
      bestTime: '20:00 (hora Bolivia)',
      format: 'video_corto',
    },
  ],
  [
    {
      id: 'rec-rbt-2',
      platform: 'tiktok',
      hook: 'Del Mercado Central a tu barrio sin regatear en Riberalta 🚕',
      caption: 'En LlamaGO sabes el precio antes de pedir tu viaje. Rápido, seguro y con conductores verificados de Riberalta.',
      hashtags: ['#LlamaGO', '#Riberalta', '#Beni', '#TaxiRiberalta'],
      bestTime: '19:00 (hora Bolivia)',
      format: 'video_corto',
    },
    {
      id: 'rec-fb-2',
      platform: 'facebook',
      hook: '🏪 ¿Tienes restaurante, tienda o farmacia en Riberalta? Regístralo GRATIS',
      caption: 'Publica tu menú en LlamaGO sin pagar comisiones sobre tus productos y recibe pedidos nuevos cada día.',
      hashtags: ['#LlamaGO', '#NegociosRiberalta', '#EmprendedoresBeni'],
      bestTime: '10:30 (hora Bolivia)',
      format: 'carrusel',
    },
    {
      id: 'rec-safe-1',
      platform: 'both',
      hook: 'Viaja viendo la foto real de tu conductor y su vehículo ✅',
      caption: 'En LlamaGO verificamos a cada conductor en Riberalta antes de salir a ruta. Seguridad real para ti y tu familia.',
      hashtags: ['#LlamaGO', '#ViajeSeguro', '#Riberalta'],
      bestTime: '17:30 (hora Bolivia)',
      format: 'historia',
    },
  ],
];

function pickCuratedPack(now: number): SocialRecommendation[] {
  const bucket = Math.floor(now / RECOMMENDATIONS_TTL_MS) % CURATED_ROTATION.length;
  return CURATED_ROTATION[bucket];
}

/**
 * Obtiene recomendaciones cacheadas (solo Riberalta). Solo genera nuevas si venció el ciclo de 72 h.
 * No expone ningún prompt libre para evitar consumo accidental de cuota.
 */
export async function getOrRefreshRecommendations(forceIfExpired = false): Promise<CachedRecommendations> {
  const now = Date.now();
  const db = getAdminDb();

  if (!db) {
    return {
      items: pickCuratedPack(now),
      generatedAtMs: now,
      nextRefreshAtMs: now + RECOMMENDATIONS_TTL_MS,
      source: 'curated',
    };
  }

  const ref = db.collection('system_config').doc('social_recommendations');
  const snap = await ref.get().catch(() => null);
  const data = snap?.data();

  const existingItems = Array.isArray(data?.items) ? (data.items as SocialRecommendation[]) : [];
  const hasSantaCruz = existingItems.some((item) =>
    /santa\s*cruz|\bscz\b/i.test(`${item.hook} ${item.caption} ${(item.hashtags || []).join(' ')}`),
  );
  const generatedAtMs = Number(data?.generatedAtMs || 0);
  const nextRefreshAtMs = generatedAtMs + RECOMMENDATIONS_TTL_MS;

  if (existingItems.length > 0 && !hasSantaCruz && now < nextRefreshAtMs) {
    return {
      items: existingItems,
      generatedAtMs,
      nextRefreshAtMs,
      source: (data?.source as 'curated' | 'ai_cached') || 'curated',
    };
  }

  if (!forceIfExpired && !hasSantaCruz && existingItems.length > 0) {
    return {
      items: existingItems,
      generatedAtMs,
      nextRefreshAtMs,
      source: (data?.source as 'curated' | 'ai_cached') || 'curated',
    };
  }

  const items = pickCuratedPack(now);
  const payload: CachedRecommendations = {
    items,
    generatedAtMs: now,
    nextRefreshAtMs: now + RECOMMENDATIONS_TTL_MS,
    source: 'curated',
  };

  await ref.set(payload, { merge: true }).catch(() => {});
  return payload;
}
