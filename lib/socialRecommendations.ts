import 'server-only';
import crypto from 'node:crypto';
import { getAdminDb } from '@/lib/firebaseAdmin';
import type { SocialVideoStat } from '@/lib/socialApi';

/**
 * Recomendaciones automáticas + Analizador Viral IA para TikTok y Facebook.
 *
 * Alcance actual: SOLO Riberalta (Beni). Santa Cruz se agregará cuando el dueño lo indique.
 *
 * Política estricta de ahorro de cuota:
 *  - NO acepta preguntas ni prompts libres del usuario.
 *  - Máximo 1 llamada a Vertex AI Gemini cada 72 horas (3 días), guardada en caché en
 *    `system_config/social_recommendations`.
 *  - Analiza tus videos/posts reales (`social_videos`) para encontrar cuál funcionó mejor,
 *    extraer la "magia" de por qué se hizo viral y proponer 3 nuevas ideas para Riberalta.
 *  - Si aún no hay tokens de API conectados o falla Vertex AI, usa el banco curado (0 tokens).
 */

export const RECOMMENDATIONS_TTL_MS = 72 * 60 * 60 * 1000; // 3 días
const VERTEX_MODEL = process.env.VERTEX_MODEL || 'gemini-3-flash-preview';
const VERTEX_LOCATION = process.env.VERTEX_LOCATION || 'global';

export interface SocialRecommendation {
  id: string;
  platform: 'tiktok' | 'facebook' | 'both';
  hook: string;
  caption: string;
  hashtags: string[];
  bestTime: string;
  format: 'video_corto' | 'carrusel' | 'imagen' | 'historia';
}

export interface ViralAnalysis {
  topVideoTitle: string;
  topVideoPlatform: 'facebook' | 'tiktok';
  topVideoViews: number;
  whyItWorked: string;
  nextVideoTip: string;
}

export interface CachedRecommendations {
  items: SocialRecommendation[];
  viralAnalysis: ViralAnalysis | null;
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

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

async function getVertexToken(): Promise<{ token: string; projectId: string } | null> {
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_B64;
  if (!b64) return null;
  try {
    const sa = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    if (!sa?.project_id || !sa?.client_email || !sa?.private_key) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64Url(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/cloud-platform',
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSec,
        exp: nowSec + 3600,
      }),
    );
    const unsigned = `${header}.${claims}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const signature = signer.sign(String(sa.private_key).replace(/\\n/g, '\n')).toString('base64url');
    const jwt = `${unsigned}.${signature}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token) return null;
    return { token: String(data.access_token), projectId: String(sa.project_id) };
  } catch {
    return null;
  }
}

/**
 * Llama a Vertex AI Gemini (1 sola llamada compacta) para analizar los videos reales
 * más virales de LlamaGO y extraer qué funcionó + 3 ideas SOLO para Riberalta.
 */
async function runViralAiAnalysis(videos: SocialVideoStat[]): Promise<{
  viralAnalysis: ViralAnalysis;
  items: SocialRecommendation[];
} | null> {
  if (videos.length === 0) return null;
  const auth = await getVertexToken();
  if (!auth) return null;

  const sorted = [...videos]
    .sort((a, b) => b.views + b.likes * 10 + b.comments * 20 - (a.views + a.likes * 10 + a.comments * 20))
    .slice(0, 8);
  const top = sorted[0];

  const summary = sorted
    .map(
      (v, i) =>
        `${i + 1}. [${v.platform}] "${v.title.slice(0, 90)}" | vistas:${v.views} likes:${v.likes} com:${v.comments} comp:${v.shares}`,
    )
    .join('\n');

  const prompt =
    `Eres estratega de contenido viral para LlamaGO (app de mototaxi, taxi auto, delivery y mandados SOLO en Riberalta, Beni, Bolivia; NO menciones Santa Cruz).\n` +
    `Analiza estas métricas reales:\n${summary}\n\n` +
    `Responde SOLO JSON válido sin markdown con esta estructura exacta:\n` +
    `{"whyItWorked":"1-2 frases cortas explicando la magia de por qué el video #1 funcionó","nextVideoTip":"1 frase concreta de acción para replicar ese éxito","ideas":[{"platform":"tiktok","hook":"gancho corto","caption":"texto corto","hashtags":["#LlamaGO","#Riberalta"],"bestTime":"18:30 (hora Bolivia)","format":"video_corto"}]}` +
    `\nGenera exactamente 3 ideas para Riberalta.`;

  const host =
    VERTEX_LOCATION === 'global'
      ? 'https://aiplatform.googleapis.com'
      : `https://${VERTEX_LOCATION}-aiplatform.googleapis.com`;
  const url = `${host}/v1/projects/${auth.projectId}/locations/${VERTEX_LOCATION}/publishers/google/models/${VERTEX_MODEL}:generateContent`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 600,
          responseMimeType: 'application/json',
        },
      }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText);
    const items: SocialRecommendation[] = Array.isArray(parsed?.ideas)
      ? parsed.ideas.slice(0, 3).map((it: any, idx: number) => ({
          id: `ai-${Date.now()}-${idx}`,
          platform:
            it.platform === 'tiktok' || it.platform === 'facebook' || it.platform === 'both'
              ? it.platform
              : 'tiktok',
          hook: String(it.hook || '').slice(0, 140),
          caption: String(it.caption || '').slice(0, 400),
          hashtags: Array.isArray(it.hashtags)
            ? it.hashtags.map((h: unknown) => String(h)).slice(0, 6)
            : ['#LlamaGO', '#Riberalta'],
          bestTime: String(it.bestTime || '18:30 (hora Bolivia)').slice(0, 40),
          format:
            it.format === 'carrusel' || it.format === 'imagen' || it.format === 'historia'
              ? it.format
              : 'video_corto',
        }))
      : [];

    if (items.length === 0) return null;
    return {
      viralAnalysis: {
        topVideoTitle: top.title,
        topVideoPlatform: top.platform,
        topVideoViews: top.views,
        whyItWorked: String(parsed.whyItWorked || 'Excelente retención e interés local en Riberalta.').slice(0, 240),
        nextVideoTip: String(parsed.nextVideoTip || 'Repite el mismo gancho en los primeros 3 segundos.').slice(0, 200),
      },
      items,
    };
  } catch {
    return null;
  }
}

/**
 * Obtiene recomendaciones + análisis viral cacheados (solo Riberalta).
 * Solo llama a Vertex AI si venció el cooldown de 72 h y hay videos reales en `social_videos`.
 */
export async function getOrRefreshRecommendations(forceIfExpired = false): Promise<CachedRecommendations> {
  const now = Date.now();
  const db = getAdminDb();

  if (!db) {
    return {
      items: pickCuratedPack(now),
      viralAnalysis: null,
      generatedAtMs: now,
      nextRefreshAtMs: now + RECOMMENDATIONS_TTL_MS,
      source: 'curated',
    };
  }

  const ref = db.collection('system_config').doc('social_recommendations');
  const snap = await ref.get().catch(() => null);
  const data = snap?.data();

  const existingItems = Array.isArray(data?.items) ? (data.items as SocialRecommendation[]) : [];
  const existingViral = (data?.viralAnalysis as ViralAnalysis | null) ?? null;
  const hasSantaCruz = existingItems.some((item) =>
    /santa\s*cruz|\bscz\b/i.test(`${item.hook} ${item.caption} ${(item.hashtags || []).join(' ')}`),
  );
  const generatedAtMs = Number(data?.generatedAtMs || 0);
  const nextRefreshAtMs = generatedAtMs + RECOMMENDATIONS_TTL_MS;

  if (existingItems.length > 0 && !hasSantaCruz && now < nextRefreshAtMs) {
    return {
      items: existingItems,
      viralAnalysis: existingViral,
      generatedAtMs,
      nextRefreshAtMs,
      source: (data?.source as 'curated' | 'ai_cached') || 'curated',
    };
  }

  if (!forceIfExpired && !hasSantaCruz && existingItems.length > 0) {
    return {
      items: existingItems,
      viralAnalysis: existingViral,
      generatedAtMs,
      nextRefreshAtMs,
      source: (data?.source as 'curated' | 'ai_cached') || 'curated',
    };
  }

  // Si hay videos reales sincronizados, intenta 1 análisis compacto de Vertex AI (máx 1 vez / 72h)
  const vidsSnap = await db.collection('social_videos').limit(20).get().catch(() => null);
  const videos: SocialVideoStat[] = (vidsSnap?.docs || []).map((d) => d.data() as SocialVideoStat);
  const aiResult = await runViralAiAnalysis(videos);

  const payload: CachedRecommendations = aiResult
    ? {
        items: aiResult.items,
        viralAnalysis: aiResult.viralAnalysis,
        generatedAtMs: now,
        nextRefreshAtMs: now + RECOMMENDATIONS_TTL_MS,
        source: 'ai_cached',
      }
    : {
        items: pickCuratedPack(now),
        viralAnalysis: existingViral,
        generatedAtMs: now,
        nextRefreshAtMs: now + RECOMMENDATIONS_TTL_MS,
        source: 'curated',
      };

  await ref.set(payload, { merge: true }).catch(() => {});
  return payload;
}
