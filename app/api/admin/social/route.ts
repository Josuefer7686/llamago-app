import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getAdminSession } from '@/lib/adminAuth';
import { getSocialApiStatus, syncOfficialSocialApis } from '@/lib/socialApi';
import { getOrRefreshRecommendations } from '@/lib/socialRecommendations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type SocialPlatform = 'tiktok' | 'facebook';
export type PostPlatform = 'tiktok' | 'facebook' | 'both';
export type PostStatus = 'idea' | 'draft' | 'scheduled' | 'published';

const VALID_PLATFORMS = new Set<string>(['tiktok', 'facebook']);
const VALID_POST_PLATFORMS = new Set<string>(['tiktok', 'facebook', 'both']);
const VALID_STATUSES = new Set<string>(['idea', 'draft', 'scheduled', 'published']);

function cleanStr(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

function cleanNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/**
 * GET /api/admin/social
 * Disponible para ADMIN (Fernando) y MANAGER (Eric).
 * Devuelve: cuentas vinculadas (TikTok/Facebook), calendario de posts, métricas y
 * recomendaciones automáticas cacheadas (máx. 1 refresco cada 72 h).
 */
export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  try {
    const [accountsSnap, postsSnap, metricsSnap, videosSnap, recommendations] = await Promise.all([
      db.collection('system_config').doc('social_accounts').get().catch(() => null),
      db.collection('social_posts').orderBy('updatedAtMs', 'desc').limit(60).get().catch(() => db.collection('social_posts').limit(60).get()),
      db.collection('social_metrics').orderBy('recordedAtMs', 'desc').limit(24).get().catch(() => db.collection('social_metrics').limit(24).get()),
      db.collection('social_videos').limit(20).get().catch(() => null),
      getOrRefreshRecommendations(false),
    ]);

    const accData = accountsSnap?.data() || {};
    const accounts = {
      tiktok: {
        handle: cleanStr(accData.tiktok?.handle, 80),
        url: cleanStr(accData.tiktok?.url, 240),
        notes: cleanStr(accData.tiktok?.notes, 200),
        connected: Boolean(accData.tiktok?.handle || accData.tiktok?.url),
        updatedAtMs: Number(accData.tiktok?.updatedAtMs || 0),
      },
      facebook: {
        handle: cleanStr(accData.facebook?.handle, 80),
        url: cleanStr(accData.facebook?.url, 240),
        notes: cleanStr(accData.facebook?.notes, 200),
        connected: Boolean(accData.facebook?.handle || accData.facebook?.url),
        updatedAtMs: Number(accData.facebook?.updatedAtMs || 0),
      },
    };

    const posts = postsSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const metrics = metricsSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const topVideos = (videosSnap?.docs || [])
      .map((d) => ({ id: d.id, ...(d.data() || {}) }))
      .sort((a: any, b: any) => (Number(b.views) || 0) - (Number(a.views) || 0))
      .slice(0, 10);

    return NextResponse.json({
      ok: true,
      role: session.role,
      apiStatus: getSocialApiStatus(),
      accounts,
      posts,
      metrics,
      topVideos,
      recommendations,
    });
  } catch (err) {
    console.error('[admin/social GET] Error:', err);
    return NextResponse.json({ ok: false, error: 'No se pudo cargar el centro social.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/social
 * Acciones permitidas para ADMIN y MANAGER:
 *  - `save_account`: guarda handle/url/notas de TikTok o Facebook.
 *  - `create_post`: crea idea/borrador/programado/publicado.
 *  - `update_post`: edita título, texto, estado o fecha programada.
 *  - `delete_post`: elimina un borrador/post por id.
 *  - `save_metrics`: registra estadísticas (seguidores, vistas, likes, comentarios, compartidos, alcance).
 *  - `refresh_recommendations`: refresca recomendaciones automáticas SOLO si venció el cooldown de 72 h.
 */
export async function POST(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const action = cleanStr(body?.action, 40);
  const now = Date.now();

  if (action === 'save_account') {
    const platform = cleanStr(body?.platform, 20);
    if (!VALID_PLATFORMS.has(platform)) {
      return NextResponse.json({ ok: false, error: 'Plataforma inválida (tiktok o facebook).' }, { status: 400 });
    }
    const handle = cleanStr(body?.handle, 80);
    const url = cleanStr(body?.url, 240);
    const notes = cleanStr(body?.notes, 200);
    if (url && !/^https?:\/\//i.test(url)) {
      return NextResponse.json({ ok: false, error: 'El enlace debe empezar con https://' }, { status: 400 });
    }
    await db.collection('system_config').doc('social_accounts').set(
      {
        [platform]: {
          handle,
          url,
          notes,
          updatedBy: session.user,
          updatedAtMs: now,
        },
      },
      { merge: true },
    );
    return NextResponse.json({ ok: true, platform, handle, url });
  }

  if (action === 'create_post') {
    const platform = cleanStr(body?.platform || 'both', 20);
    const status = cleanStr(body?.status || 'draft', 20);
    const title = cleanStr(body?.title, 120);
    const caption = cleanStr(body?.caption, 1500);
    if (!VALID_POST_PLATFORMS.has(platform)) {
      return NextResponse.json({ ok: false, error: 'Plataforma inválida.' }, { status: 400 });
    }
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json({ ok: false, error: 'Estado inválido.' }, { status: 400 });
    }
    if (!title && !caption) {
      return NextResponse.json({ ok: false, error: 'Escribe un título o texto para la publicación.' }, { status: 400 });
    }
    const hashtags = Array.isArray(body?.hashtags)
      ? body.hashtags.map((h: unknown) => cleanStr(h, 40)).filter(Boolean).slice(0, 15)
      : cleanStr(body?.hashtags, 300)
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15);

    const post = {
      platform,
      status,
      title: title || caption.slice(0, 60),
      caption,
      hashtags,
      mediaNote: cleanStr(body?.mediaNote, 300),
      scheduledDate: cleanStr(body?.scheduledDate, 30),
      createdBy: session.user,
      createdAtMs: now,
      updatedAtMs: now,
    };
    const ref = await db.collection('social_posts').add(post);
    return NextResponse.json({ ok: true, id: ref.id, post: { id: ref.id, ...post } });
  }

  if (action === 'update_post') {
    const id = cleanStr(body?.id, 80);
    if (!id || id.includes('/')) {
      return NextResponse.json({ ok: false, error: 'ID de publicación inválido.' }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updatedAtMs: now, updatedBy: session.user };
    if (body?.platform !== undefined) {
      const p = cleanStr(body.platform, 20);
      if (!VALID_POST_PLATFORMS.has(p)) return NextResponse.json({ ok: false, error: 'Plataforma inválida.' }, { status: 400 });
      patch.platform = p;
    }
    if (body?.status !== undefined) {
      const s = cleanStr(body.status, 20);
      if (!VALID_STATUSES.has(s)) return NextResponse.json({ ok: false, error: 'Estado inválido.' }, { status: 400 });
      patch.status = s;
    }
    if (body?.title !== undefined) patch.title = cleanStr(body.title, 120);
    if (body?.caption !== undefined) patch.caption = cleanStr(body.caption, 1500);
    if (body?.mediaNote !== undefined) patch.mediaNote = cleanStr(body.mediaNote, 300);
    if (body?.scheduledDate !== undefined) patch.scheduledDate = cleanStr(body.scheduledDate, 30);

    await db.collection('social_posts').doc(id).set(patch, { merge: true });
    return NextResponse.json({ ok: true, id });
  }

  if (action === 'delete_post') {
    const id = cleanStr(body?.id, 80);
    if (!id || id.includes('/')) {
      return NextResponse.json({ ok: false, error: 'ID inválido.' }, { status: 400 });
    }
    await db.collection('social_posts').doc(id).delete();
    return NextResponse.json({ ok: true, id });
  }

  if (action === 'save_metrics') {
    const platform = cleanStr(body?.platform, 20);
    if (!VALID_PLATFORMS.has(platform)) {
      return NextResponse.json({ ok: false, error: 'Plataforma inválida (tiktok o facebook).' }, { status: 400 });
    }
    const period = cleanStr(body?.period, 30) || new Date(now).toISOString().slice(0, 10);
    const docId = `${platform}_${period.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const entry = {
      platform,
      period,
      followers: cleanNum(body?.followers),
      views: cleanNum(body?.views),
      likes: cleanNum(body?.likes),
      comments: cleanNum(body?.comments),
      shares: cleanNum(body?.shares),
      reach: cleanNum(body?.reach),
      recordedBy: session.user,
      recordedAtMs: now,
    };
    await db.collection('social_metrics').doc(docId).set(entry, { merge: true });
    return NextResponse.json({ ok: true, id: docId, entry });
  }

  if (action === 'refresh_recommendations') {
    const recommendations = await getOrRefreshRecommendations(true);
    return NextResponse.json({ ok: true, recommendations });
  }

  if (action === 'sync_now') {
    const sync = await syncOfficialSocialApis();
    const recommendations = await getOrRefreshRecommendations(false);
    return NextResponse.json({ ok: true, sync, recommendations });
  }

  return NextResponse.json({ ok: false, error: 'Acción no válida.' }, { status: 400 });
}
