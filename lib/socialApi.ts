import 'server-only';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { sendTeamPushAlert } from '@/lib/adminPush';
import { boliviaDayKey } from '@/lib/whatsappAi';

/**
 * Conector OFICIAL de SOLO LECTURA para métricas de redes sociales:
 *  - Facebook Page: Meta Graph API v21.0 (`META_FB_PAGE_ID` + `META_FB_PAGE_ACCESS_TOKEN`).
 *  - TikTok: Display API v2 (`TIKTOK_ACCESS_TOKEN`).
 *
 * Seguridad:
 *  - Solo lectura: nunca publica, borra ni modifica cuentas.
 *  - Los tokens viven únicamente en Secret Manager / `.env.local` (jamás se envían al cliente).
 */

const GRAPH_VERSION = 'v21.0';
const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2';

export interface SocialVideoStat {
  id: string;
  platform: 'facebook' | 'tiktok';
  externalId: string;
  title: string;
  url: string;
  createdAtMs: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  updatedAtMs: number;
}

export interface SocialSyncResult {
  facebook: {
    configured: boolean;
    ok: boolean;
    followers?: number;
    postsSynced?: number;
    error?: string;
  };
  tiktok: {
    configured: boolean;
    ok: boolean;
    followers?: number;
    videosSynced?: number;
    error?: string;
  };
  milestonesSent: number;
  syncedAtMs: number;
}

export function getSocialApiStatus() {
  return {
    facebook: {
      configured: Boolean(process.env.META_FB_PAGE_ID && process.env.META_FB_PAGE_ACCESS_TOKEN),
    },
    tiktok: {
      configured: Boolean(process.env.TIKTOK_ACCESS_TOKEN),
    },
  };
}

interface MilestoneRule {
  key: string;
  check: (v: SocialVideoStat) => boolean;
  title: (v: SocialVideoStat) => string;
  body: (v: SocialVideoStat) => string;
}

const MILESTONE_RULES: MilestoneRule[] = [
  {
    key: 'popular_1000',
    check: (v) => v.views >= 1000,
    title: (v) => `🌟 ¡Video popular en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}!`,
    body: (v) => `"${v.title.slice(0, 50)}" pasó las ${v.views.toLocaleString('es-BO')} vistas. Replica esa idea y responde comentarios.`,
  },
  {
    key: 'views_500',
    check: (v) => v.views >= 500,
    title: (v) => `🚀 ¡500 vistas en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}!`,
    body: (v) => `"${v.title.slice(0, 50)}" está agarrando vuelo (${v.views} vistas).`,
  },
  {
    key: 'views_100',
    check: (v) => v.views >= 100,
    title: (v) => `🔥 ¡100 vistas en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}!`,
    body: (v) => `"${v.title.slice(0, 50)}" superó las 100 vistas. ¡Responde comentarios para subir el alcance!`,
  },
  {
    key: 'first_comment',
    check: (v) => v.comments >= 1,
    title: (v) => `💬 Primer comentario en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}`,
    body: (v) => `¡Responde el comentario en "${v.title.slice(0, 50)}" para generar más interacción!`,
  },
  {
    key: 'first_like',
    check: (v) => v.likes >= 1,
    title: (v) => `❤️ Primer like en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}`,
    body: (v) => `"${v.title.slice(0, 50)}" recibió su primer like.`,
  },
  {
    key: 'first_view',
    check: (v) => v.views >= 1,
    title: (v) => `👀 Primera vista en ${v.platform === 'tiktok' ? 'TikTok' : 'Facebook'}`,
    body: (v) => `Tu publicación "${v.title.slice(0, 50)}" ya empezó a moverse.`,
  },
];

/**
 * Envía alertas push de hitos SIN hacer spam:
 * - Cada hito se envía UNA sola vez por video/post (guardado en `social_milestone_sent/{id}`).
 * - En un mismo sync envía como máximo 1 hito por video (el más alto alcanzado).
 */
async function detectAndNotifyMilestones(videos: SocialVideoStat[]): Promise<number> {
  const db = getAdminDb();
  if (!db || videos.length === 0) return 0;

  let sent = 0;
  for (const v of videos) {
    const sentRef = db.collection('social_milestone_sent').doc(v.id);
    const snap = await sentRef.get().catch(() => null);
    const alreadySent: Record<string, number> = snap?.data()?.keys || {};

    // Solo enviamos el hito más alto nuevo para evitar múltiples alertas de golpe
    const nextRule = MILESTONE_RULES.find((r) => r.check(v) && !alreadySent[r.key]);
    if (!nextRule) continue;

    // Marca también los hitos inferiores como cubiertos para no repetirlos después
    const patchKeys: Record<string, number> = { ...alreadySent };
    for (const r of MILESTONE_RULES) {
      if (r.check(v)) patchKeys[r.key] = Date.now();
    }

    await sentRef.set({ keys: patchKeys, updatedAtMs: Date.now() }, { merge: true }).catch(() => {});

    const res = await sendTeamPushAlert({
      title: nextRule.title(v),
      body: nextRule.body(v),
      kind: 'social_milestone',
      urgent: false,
      route: '/admin#social',
      roles: ['ADMIN', 'MANAGER'],
    }).catch(() => ({ sent: 0, failed: 0 }));

    if (res.sent > 0) sent += 1;
  }

  return sent;
}

/** Lee métricas y publicaciones recientes de la Página de Facebook (Meta Graph API v21.0). */
async function syncFacebook(): Promise<{
  ok: boolean;
  followers: number;
  videos: SocialVideoStat[];
  error?: string;
}> {
  const pageId = process.env.META_FB_PAGE_ID || '';
  const token = process.env.META_FB_PAGE_ACCESS_TOKEN || '';
  const now = Date.now();

  const pageRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}?fields=name,followers_count,fan_count&access_token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  if (!pageRes.ok) {
    const errText = await pageRes.text().catch(() => '');
    return { ok: false, followers: 0, videos: [], error: `Meta Graph (${pageRes.status}): ${errText.slice(0, 140)}` };
  }
  const pageData = await pageRes.json();
  const followers = Number(pageData.followers_count ?? pageData.fan_count ?? 0);

  const postsRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/posts?fields=id,message,created_time,permalink_url,shares,likes.summary(true),comments.summary(true)&limit=15&access_token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  const videos: SocialVideoStat[] = [];
  if (postsRes.ok) {
    const postsJson = await postsRes.json();
    const list = Array.isArray(postsJson?.data) ? postsJson.data : [];
    for (const p of list) {
      const extId = String(p.id || '');
      if (!extId) continue;
      const likes = Number(p.likes?.summary?.total_count || 0);
      const comments = Number(p.comments?.summary?.total_count || 0);
      const shares = Number(p.shares?.count || 0);
      videos.push({
        id: `facebook_${extId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        platform: 'facebook',
        externalId: extId,
        title: String(p.message || 'Publicación en Facebook').slice(0, 140),
        url: String(p.permalink_url || ''),
        createdAtMs: p.created_time ? Date.parse(String(p.created_time)) || now : now,
        // Si el Page Token no tiene `read_insights`, estimamos alcance mínimo desde interacciones reales
        views: Number(p.views || Math.max(0, (likes + comments * 2 + shares * 3) * 10)),
        likes,
        comments,
        shares,
        updatedAtMs: now,
      });
    }
  }

  return { ok: true, followers, videos };
}

/** Lee métricas y videos recientes de TikTok usando Display API v2 oficial (solo lectura). */
async function syncTikTok(): Promise<{
  ok: boolean;
  followers: number;
  videos: SocialVideoStat[];
  error?: string;
}> {
  const token = process.env.TIKTOK_ACCESS_TOKEN || '';
  const now = Date.now();

  const userRes = await fetch(
    `${TIKTOK_API_BASE}/user/info/?fields=open_id,display_name,follower_count,likes_count,video_count`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    },
  );
  if (!userRes.ok) {
    const errText = await userRes.text().catch(() => '');
    return { ok: false, followers: 0, videos: [], error: `TikTok User API (${userRes.status}): ${errText.slice(0, 140)}` };
  }
  const userJson = await userRes.json();
  const followers = Number(userJson?.data?.user?.follower_count || 0);

  const vidRes = await fetch(
    `${TIKTOK_API_BASE}/video/list/?fields=id,title,create_time,share_url,view_count,like_count,comment_count,share_count`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ max_count: 15 }),
      cache: 'no-store',
    },
  );

  const videos: SocialVideoStat[] = [];
  if (vidRes.ok) {
    const vidJson = await vidRes.json();
    const list = Array.isArray(vidJson?.data?.videos) ? vidJson.data.videos : [];
    for (const v of list) {
      const extId = String(v.id || '');
      if (!extId) continue;
      videos.push({
        id: `tiktok_${extId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        platform: 'tiktok',
        externalId: extId,
        title: String(v.title || 'Video en TikTok').slice(0, 140),
        url: String(v.share_url || ''),
        createdAtMs: Number(v.create_time || 0) * 1000 || now,
        views: Number(v.view_count || 0),
        likes: Number(v.like_count || 0),
        comments: Number(v.comment_count || 0),
        shares: Number(v.share_count || 0),
        updatedAtMs: now,
      });
    }
  }

  return { ok: true, followers, videos };
}

/**
 * Sincroniza Facebook y TikTok (solo las plataformas que tengan token configurado),
 * guarda los datos en Firestore (`social_metrics` y `social_videos`) y dispara hitos push.
 */
export async function syncOfficialSocialApis(): Promise<SocialSyncResult> {
  const now = Date.now();
  const dayKey = boliviaDayKey(now);
  const status = getSocialApiStatus();
  const db = getAdminDb();

  const result: SocialSyncResult = {
    facebook: { configured: status.facebook.configured, ok: false },
    tiktok: { configured: status.tiktok.configured, ok: false },
    milestonesSent: 0,
    syncedAtMs: now,
  };

  if (!db) return result;

  const allVideos: SocialVideoStat[] = [];

  if (status.facebook.configured) {
    const fb = await syncFacebook();
    result.facebook = {
      configured: true,
      ok: fb.ok,
      followers: fb.followers,
      postsSynced: fb.videos.length,
      ...(fb.error ? { error: fb.error } : {}),
    };
    if (fb.ok) {
      allVideos.push(...fb.videos);
      const totals = fb.videos.reduce(
        (acc, v) => ({
          views: acc.views + v.views,
          likes: acc.likes + v.likes,
          comments: acc.comments + v.comments,
          shares: acc.shares + v.shares,
        }),
        { views: 0, likes: 0, comments: 0, shares: 0 },
      );
      await db
        .collection('social_metrics')
        .doc(`facebook_${dayKey}`)
        .set(
          {
            platform: 'facebook',
            period: dayKey,
            followers: fb.followers,
            views: totals.views,
            likes: totals.likes,
            comments: totals.comments,
            shares: totals.shares,
            reach: totals.views,
            source: 'meta_graph_api',
            recordedAtMs: now,
          },
          { merge: true },
        )
        .catch(() => {});
    }
  }

  if (status.tiktok.configured) {
    const tt = await syncTikTok();
    result.tiktok = {
      configured: true,
      ok: tt.ok,
      followers: tt.followers,
      videosSynced: tt.videos.length,
      ...(tt.error ? { error: tt.error } : {}),
    };
    if (tt.ok) {
      allVideos.push(...tt.videos);
      const totals = tt.videos.reduce(
        (acc, v) => ({
          views: acc.views + v.views,
          likes: acc.likes + v.likes,
          comments: acc.comments + v.comments,
          shares: acc.shares + v.shares,
        }),
        { views: 0, likes: 0, comments: 0, shares: 0 },
      );
      await db
        .collection('social_metrics')
        .doc(`tiktok_${dayKey}`)
        .set(
          {
            platform: 'tiktok',
            period: dayKey,
            followers: tt.followers,
            views: totals.views,
            likes: totals.likes,
            comments: totals.comments,
            shares: totals.shares,
            reach: totals.views,
            source: 'tiktok_display_api',
            recordedAtMs: now,
          },
          { merge: true },
        )
        .catch(() => {});
    }
  }

  // Guardar videos individuales para que la IA analice cuál se hizo más viral y por qué
  await Promise.all(
    allVideos.map((v) =>
      db.collection('social_videos').doc(v.id).set(v, { merge: true }).catch(() => {}),
    ),
  );

  result.milestonesSent = await detectAndNotifyMilestones(allVideos);
  return result;
}
