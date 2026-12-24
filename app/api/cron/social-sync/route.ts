import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/adminAuth';
import { syncOfficialSocialApis } from '@/lib/socialApi';
import { getOrRefreshRecommendations } from '@/lib/socialRecommendations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: NextRequest): boolean {
  if (getAdminSession(req)) return true;
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;
  const auth = req.headers.get('authorization') || '';
  const querySecret = req.nextUrl.searchParams.get('secret') || '';
  return auth === `Bearer ${secret}` || querySecret === secret;
}

/**
 * GET / POST /api/cron/social-sync
 * Sincronización periódica (solo lectura) de Facebook Graph API y TikTok Display API:
 *  - Actualiza `social_metrics` y `social_videos`.
 *  - Dispara alertas push de hitos sin spam (1.ª vista, 1.er like, 1.er comentario, 100/500/1000+ vistas).
 *  - Si venció el cooldown de 72 h, actualiza el análisis viral IA (solo Riberalta).
 */
async function runSocialSync(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const sync = await syncOfficialSocialApis();
    const recommendations = await getOrRefreshRecommendations(false);
    return NextResponse.json({ ok: true, sync, recommendations });
  } catch (err) {
    console.error('[cron/social-sync] Error:', err);
    return NextResponse.json({ ok: false, error: 'Error sincronizando redes sociales.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return runSocialSync(req);
}

export async function POST(req: NextRequest) {
  return runSocialSync(req);
}
