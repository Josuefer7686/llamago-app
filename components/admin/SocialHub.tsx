'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Calendar, Check, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { adminApi } from '@/lib/adminBridge';

interface AccountInfo {
  handle: string;
  url: string;
  notes: string;
  connected: boolean;
}

interface Recommendation {
  id: string;
  platform: 'tiktok' | 'facebook' | 'both';
  hook: string;
  caption: string;
  hashtags: string[];
  bestTime: string;
}

interface SocialPost {
  id: string;
  platform: 'tiktok' | 'facebook' | 'both';
  status: 'idea' | 'draft' | 'scheduled' | 'published';
  title: string;
  caption: string;
  hashtags?: string[];
  mediaNote?: string;
  scheduledDate?: string;
  updatedAtMs?: number;
}

interface MetricRow {
  id?: string;
  platform: 'tiktok' | 'facebook';
  period: string;
  followers: number;
  views: number;
  likes?: number;
  comments?: number;
  shares?: number;
  reach?: number;
}

type SocialView = 'home' | 'accounts' | 'posts' | 'metrics';
type PostFilter = 'all' | 'draft' | 'scheduled' | 'published';

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildChartPath(values: number[], width: number, height: number): string {
  if (values.length < 2) {
    return `M 0 ${height * 0.72} C ${width * 0.25} ${height * 0.6}, ${width * 0.55} ${height * 0.35}, ${width} ${height * 0.22}`;
  }
  const max = Math.max(...values, 1);
  const step = width / (values.length - 1);
  return values
    .map((v, i) => {
      const x = i * step;
      const y = height - (v / max) * (height - 16) - 8;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

const STATUS_LABEL: Record<SocialPost['status'], string> = {
  idea: 'Idea',
  draft: 'Borrador',
  scheduled: 'Programada',
  published: 'Publicada',
};

const PLATFORM_LABEL: Record<SocialPost['platform'], string> = {
  tiktok: 'TikTok',
  facebook: 'Facebook',
  both: 'Ambas',
};

/**
 * Centro unificado de Redes Sociales (TikTok y Facebook):
 * - Vista principal (`home`) — fiel a la Pantalla 5 de la primera imagen.
 * - Subvista `accounts` ("Vincular cuentas") — fiel a la Pantalla 1 de la segunda imagen.
 * - Subvista `posts` ("Publicaciones") — fiel a la Pantalla 2 de la segunda imagen.
 * - Subvista `metrics` ("Cargar métricas") — fiel a la Pantalla 3 de la segunda imagen.
 */
export function SocialHub({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [subView, setSubView] = useState<SocialView>('home');
  const [tiktok, setTiktok] = useState<AccountInfo>({ handle: '', url: '', notes: '', connected: false });
  const [facebook, setFacebook] = useState<AccountInfo>({ handle: '', url: '', notes: '', connected: false });
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [metrics, setMetrics] = useState<MetricRow[]>([]);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Estados de "Vincular cuentas"
  const [ttForm, setTtForm] = useState({ handle: '', url: '', notes: '' });
  const [fbForm, setFbForm] = useState({ handle: '', url: '' });
  const [savingAcc, setSavingAcc] = useState<'tiktok' | 'facebook' | null>(null);

  // Estados de "Publicaciones"
  const [postFilter, setPostFilter] = useState<PostFilter>('all');
  const [composerOpen, setComposerOpen] = useState(true);
  const [postPlatform, setPostPlatform] = useState<SocialPost['platform']>('both');
  const [postStatus, setPostStatus] = useState<'idea' | 'draft' | 'scheduled'>('draft');
  const [postTitle, setPostTitle] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postHashtags, setPostHashtags] = useState('');
  const [postDate, setPostDate] = useState('');
  const [savingPost, setSavingPost] = useState(false);

  // Estados de "Cargar métricas"
  const [metricPlatform, setMetricPlatform] = useState<'tiktok' | 'facebook'>('tiktok');
  const [metricPeriod, setMetricPeriod] = useState(todayIso());
  const [metricForm, setMetricForm] = useState({
    followers: '',
    views: '',
    likes: '',
    comments: '',
    shares: '',
    reach: '',
  });
  const [savingMetrics, setSavingMetrics] = useState(false);

  // Estado rápido del botón "Guardar borrador" en Recomendaciones
  const [savedRecId, setSavedRecId] = useState('');
  const [savingRecId, setSavingRecId] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setError('');
    window.setTimeout(() => setToast(''), 2600);
  };

  const load = useCallback(async () => {
    try {
      const res = await adminApi.getSocial();
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.ok) {
        if (res.accounts?.tiktok) {
          setTiktok(res.accounts.tiktok);
          setTtForm({
            handle: res.accounts.tiktok.handle || '',
            url: res.accounts.tiktok.url || '',
            notes: res.accounts.tiktok.notes || '',
          });
        }
        if (res.accounts?.facebook) {
          setFacebook(res.accounts.facebook);
          setFbForm({
            handle: res.accounts.facebook.handle || '',
            url: res.accounts.facebook.url || '',
          });
        }
        if (Array.isArray(res.recommendations?.items)) setRecs(res.recommendations.items);
        if (Array.isArray(res.posts)) setPosts(res.posts);
        if (Array.isArray(res.metrics)) setMetrics(res.metrics);
      }
    } catch {}
  }, [onUnauthorized]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const saveAccount = async (platform: 'tiktok' | 'facebook') => {
    if (savingAcc) return;
    setSavingAcc(platform);
    setError('');
    try {
      const payload =
        platform === 'tiktok'
          ? { action: 'save_account', platform: 'tiktok', ...ttForm }
          : { action: 'save_account', platform: 'facebook', handle: fbForm.handle, url: fbForm.url, notes: '' };
      const res = await adminApi.postSocial(payload);
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) {
        setError(res.error || 'No se pudo guardar la cuenta.');
        return;
      }
      await load();
      showToast(platform === 'tiktok' ? 'TikTok guardado ✅' : 'Facebook guardado ✅');
    } finally {
      setSavingAcc(null);
    }
  };

  const saveRecommendationDraft = async (rec: Recommendation) => {
    if (savingRecId) return;
    setSavingRecId(rec.id);
    try {
      const res = await adminApi.postSocial({
        action: 'create_post',
        platform: rec.platform,
        status: 'draft',
        title: rec.hook,
        caption: rec.caption,
        hashtags: rec.hashtags,
        mediaNote: `Mejor hora sugerida: ${rec.bestTime}`,
      });
      if (res.status === 401) return onUnauthorized();
      if (res.ok) {
        setSavedRecId(rec.id);
        await load();
        window.setTimeout(() => setSavedRecId(''), 2500);
      }
    } finally {
      setSavingRecId('');
    }
  };

  const createPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPost) return;
    setSavingPost(true);
    setError('');
    try {
      const res = await adminApi.postSocial({
        action: 'create_post',
        platform: postPlatform,
        status: postStatus,
        title: postTitle,
        caption: postCaption,
        hashtags: postHashtags,
        scheduledDate: postDate,
      });
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) {
        setError(res.error || 'No se pudo guardar la publicación.');
        return;
      }
      setPostTitle('');
      setPostCaption('');
      setPostHashtags('');
      setPostDate('');
      await load();
      showToast('Publicación guardada ✅');
    } finally {
      setSavingPost(false);
    }
  };

  const deletePost = async (id: string) => {
    const res = await adminApi.postSocial({ action: 'delete_post', id });
    if (res.status === 401) return onUnauthorized();
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== id));
      showToast('Publicación eliminada');
    }
  };

  const saveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingMetrics) return;
    setSavingMetrics(true);
    setError('');
    try {
      const res = await adminApi.postSocial({
        action: 'save_metrics',
        platform: metricPlatform,
        period: metricPeriod,
        followers: Number(metricForm.followers || 0),
        views: Number(metricForm.views || 0),
        likes: Number(metricForm.likes || 0),
        comments: Number(metricForm.comments || 0),
        shares: Number(metricForm.shares || 0),
        reach: Number(metricForm.reach || 0),
      });
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) {
        setError(res.error || 'No se pudieron guardar las métricas.');
        return;
      }
      await load();
      showToast('Métricas guardadas ✅');
    } finally {
      setSavingMetrics(false);
    }
  };

  // ── Subvista 1: Vincular cuentas (TikTok y Facebook) ──
  if (subView === 'accounts') {
    return (
      <div className="mx-auto w-full max-w-md pb-24">
        <header className="mb-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('home')}
            aria-label="Volver a Redes Sociales"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-[#0B1116]/80 text-white/80 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
          <div>
            <h1 className="font-display text-xl font-extrabold leading-tight text-white">Vincular cuentas</h1>
            <p className="text-xs text-white/50">Conecta tus redes de LlamaGO</p>
          </div>
        </header>

        {toast && <p className="mb-3 text-center text-xs font-semibold text-emerald-300">{toast}</p>}
        {error && <p className="mb-3 text-center text-xs text-rose-300">{error}</p>}

        {/* Tarjeta TikTok */}
        <section className="rounded-[24px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-lg font-black text-white">♪</span>
              <span className="text-sm font-bold text-white">TikTok</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                tiktok.connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.08] text-white/55'
              }`}
            >
              {tiktok.connected ? 'Conectada' : 'Sin vincular'}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] text-white/55">@usuario</label>
              <input
                type="text"
                value={ttForm.handle}
                onChange={(e) => setTtForm((p) => ({ ...p, handle: e.target.value }))}
                placeholder="@llamago.bo"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/30 outline-none focus:border-[#FFC61A]/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/55">Enlace de perfil</label>
              <input
                type="url"
                value={ttForm.url}
                onChange={(e) => setTtForm((p) => ({ ...p, url: e.target.value }))}
                placeholder="https://tiktok.com/@llamago.bo"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/30 outline-none focus:border-[#FFC61A]/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/55">Notas</label>
              <input
                type="text"
                value={ttForm.notes}
                onChange={(e) => setTtForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Videos cortos Riberalta y SCZ"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/30 outline-none focus:border-[#FFC61A]/60"
              />
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => void saveAccount('tiktok')}
                disabled={savingAcc === 'tiktok'}
                className="h-9 rounded-full bg-[#FFC61A] px-5 text-xs font-black text-[#05080B] shadow-[0_0_20px_rgba(255,198,26,0.25)] transition active:scale-[0.97] disabled:opacity-50"
              >
                {savingAcc === 'tiktok' ? 'Guardando…' : 'Guardar TikTok'}
              </button>
            </div>
          </div>
        </section>

        {/* Tarjeta Facebook */}
        <section className="mt-4 rounded-[24px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-sky-500 text-xs font-black text-white">f</span>
              <span className="text-sm font-bold text-white">Facebook</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                facebook.connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.08] text-white/55'
              }`}
            >
              {facebook.connected ? 'Conectada' : 'Sin vincular'}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] text-white/55">Nombre de página</label>
              <input
                type="text"
                value={fbForm.handle}
                onChange={(e) => setFbForm((p) => ({ ...p, handle: e.target.value }))}
                placeholder="LlamaGO Bolivia"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/30 outline-none focus:border-[#FFC61A]/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/55">Enlace de página</label>
              <input
                type="url"
                value={fbForm.url}
                onChange={(e) => setFbForm((p) => ({ ...p, url: e.target.value }))}
                placeholder="https://facebook.com/llamago"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/30 outline-none focus:border-[#FFC61A]/60"
              />
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => void saveAccount('facebook')}
                disabled={savingAcc === 'facebook'}
                className="h-9 rounded-full border border-white/15 bg-white/[0.08] px-5 text-xs font-bold text-white transition hover:bg-white/[0.14] active:scale-[0.97] disabled:opacity-50"
              >
                {savingAcc === 'facebook' ? 'Guardando…' : 'Guardar Facebook'}
              </button>
            </div>
          </div>
        </section>

        <p className="mt-5 text-center text-[11px] text-white/40">
          Sincronización automática por API en Fase 2
        </p>
      </div>
    );
  }

  // ── Subvista 2: Publicaciones (Calendario, borradores y compositor) ──
  if (subView === 'posts') {
    const filteredPosts = posts.filter((p) => (postFilter === 'all' ? true : p.status === postFilter));
    return (
      <div className="mx-auto w-full max-w-md pb-24">
        <header className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('home')}
              aria-label="Volver a Redes Sociales"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-[#0B1116]/80 text-white/80 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
            <h1 className="font-display text-xl font-extrabold text-white">Publicaciones</h1>
          </div>

          <button
            type="button"
            onClick={() => setComposerOpen((o) => !o)}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-[#FFC61A] px-3.5 text-xs font-black text-[#05080B] transition active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Nueva
          </button>
        </header>

        {/* Filtros */}
        <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'draft', label: 'Borrador' },
              { id: 'scheduled', label: 'Programada' },
              { id: 'published', label: 'Publicada' },
            ] as { id: PostFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPostFilter(tab.id)}
              className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition ${
                postFilter === tab.id
                  ? 'bg-[#FFC61A] text-[#05080B]'
                  : 'border border-white/10 bg-[#0B1116]/70 text-white/75'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {toast && <p className="mb-3 text-center text-xs font-semibold text-emerald-300">{toast}</p>}
        {error && <p className="mb-3 text-center text-xs text-rose-300">{error}</p>}

        {/* Lista de publicaciones */}
        <div className="space-y-2.5">
          {filteredPosts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0B1116]/60 p-5 text-center text-xs text-white/50">
              Todavía no hay publicaciones en este filtro.
            </div>
          ) : (
            filteredPosts.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white/70">{PLATFORM_LABEL[p.platform]}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        p.status === 'scheduled' || p.status === 'published'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-[#FFC61A]/15 text-[#FFD84D]'
                      }`}
                    >
                      {STATUS_LABEL[p.status]}
                    </span>
                    <button
                      type="button"
                      onClick={() => void deletePost(p.id)}
                      aria-label="Eliminar publicación"
                      className="text-white/35 transition hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-sm font-bold text-white">{p.title}</p>
                {p.caption && <p className="mt-0.5 line-clamp-2 text-xs text-white/55">{p.caption}</p>}
                {p.scheduledDate && (
                  <p className="mt-2 text-[11px] text-white/45">{p.scheduledDate}</p>
                )}
              </div>
            ))
          )}
        </div>

        {/* Hoja inferior: Nueva publicación */}
        {composerOpen && (
          <form
            onSubmit={createPost}
            className="mt-4 rounded-[26px] border border-white/10 bg-[#0B1116]/90 p-4 backdrop-blur-2xl"
          >
            <h2 className="mb-3 font-display text-base font-extrabold text-white">Nueva publicación</h2>

            {/* Selector TikTok | Facebook | Ambas */}
            <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1">
              {(['tiktok', 'facebook', 'both'] as SocialPost['platform'][]).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setPostPlatform(plat)}
                  className={`h-8 rounded-xl text-xs font-bold transition ${
                    postPlatform === plat
                      ? 'bg-[#FFC61A] text-[#05080B]'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {PLATFORM_LABEL[plat]}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={postTitle}
                onChange={(e) => setPostTitle(e.target.value)}
                placeholder="Título"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#FFC61A]/60"
              />
              <textarea
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                placeholder="Texto / Caption"
                rows={2}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#FFC61A]/60"
              />
              <input
                type="text"
                value={postHashtags}
                onChange={(e) => setPostHashtags(e.target.value)}
                placeholder="#Hashtags"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#FFC61A]/60"
              />
              <input
                type="text"
                value={postDate}
                onChange={(e) => setPostDate(e.target.value)}
                placeholder="Fecha programada (ej. Vie 18:30)"
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#FFC61A]/60"
              />
            </div>

            {/* Radios de estado: Idea | Borrador | Programada */}
            <div className="my-3.5 flex items-center justify-around text-xs">
              {(['idea', 'draft', 'scheduled'] as const).map((st) => (
                <label key={st} className="flex cursor-pointer items-center gap-1.5 text-white/75">
                  <input
                    type="radio"
                    name="postStatus"
                    checked={postStatus === st}
                    onChange={() => setPostStatus(st)}
                    className="accent-[#FFC61A]"
                  />
                  {STATUS_LABEL[st]}
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={savingPost}
              className="h-11 w-full rounded-full bg-[#FFC61A] text-sm font-black text-[#05080B] shadow-[0_0_24px_rgba(255,198,26,0.28)] transition active:scale-[0.98] disabled:opacity-50"
            >
              {savingPost ? 'Guardando…' : 'Guardar publicación'}
            </button>
          </form>
        )}
      </div>
    );
  }

  // ── Subvista 3: Cargar métricas (Estadísticas semanales) ──
  if (subView === 'metrics') {
    const fields: { key: keyof typeof metricForm; label: string; placeholder: string }[] = [
      { key: 'followers', label: 'Seguidores', placeholder: '1,480' },
      { key: 'views', label: 'Vistas', placeholder: '14,200' },
      { key: 'likes', label: 'Likes', placeholder: '1,850' },
      { key: 'comments', label: 'Comentarios', placeholder: '142' },
      { key: 'shares', label: 'Compartidos', placeholder: '96' },
      { key: 'reach', label: 'Alcance', placeholder: '9,400' },
    ];

    return (
      <form onSubmit={saveMetrics} className="mx-auto w-full max-w-md pb-24">
        <header className="mb-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('home')}
            aria-label="Volver a Redes Sociales"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-[#0B1116]/80 text-white/80 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
          <div>
            <h1 className="font-display text-xl font-extrabold leading-tight text-white">Cargar métricas</h1>
            <p className="text-xs text-white/50">Actualización semanal</p>
          </div>
        </header>

        {/* Toggle TikTok | Facebook */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-full border border-white/10 bg-[#0B1116]/80 p-1">
          <button
            type="button"
            onClick={() => setMetricPlatform('tiktok')}
            className={`h-9 rounded-full text-xs font-bold transition ${
              metricPlatform === 'tiktok' ? 'bg-[#FFC61A] text-[#05080B]' : 'text-white/65'
            }`}
          >
            TikTok
          </button>
          <button
            type="button"
            onClick={() => setMetricPlatform('facebook')}
            className={`h-9 rounded-full text-xs font-bold transition ${
              metricPlatform === 'facebook' ? 'bg-[#FFC61A] text-[#05080B]' : 'text-white/65'
            }`}
          >
            Facebook
          </button>
        </div>

        {/* Selector de fecha */}
        <label className="mb-4 flex h-10 items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1116]/75 px-3 text-xs text-white/80">
          <span className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 text-[#FFC61A]" aria-hidden />
            Semana del
          </span>
          <input
            type="date"
            value={metricPeriod}
            onChange={(e) => setMetricPeriod(e.target.value)}
            className="bg-transparent text-xs font-semibold text-white outline-none [color-scheme:dark]"
          />
        </label>

        {toast && <p className="mb-3 text-center text-xs font-semibold text-emerald-300">{toast}</p>}
        {error && <p className="mb-3 text-center text-xs text-rose-300">{error}</p>}

        {/* Cuadrícula numérica 2×3 */}
        <div className="grid grid-cols-2 gap-3">
          {fields.map((f) => (
            <label
              key={f.key}
              className="rounded-[20px] border border-white/10 bg-[#0B1116]/75 p-3.5 backdrop-blur-xl focus-within:border-[#FFC61A]/60"
            >
              <span className="block text-[11px] font-medium text-white/55">{f.label}</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={metricForm[f.key]}
                onChange={(e) => setMetricForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                className="mt-1.5 w-full bg-transparent font-display text-2xl font-extrabold tabular-nums text-white placeholder:text-white/25 outline-none"
              />
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={savingMetrics}
          className="mt-5 h-12 w-full rounded-full bg-[#FFC61A] text-sm font-black text-[#05080B] shadow-[0_0_24px_rgba(255,198,26,0.3)] transition active:scale-[0.98] disabled:opacity-50"
        >
          {savingMetrics ? 'Guardando…' : 'Guardar métricas'}
        </button>

        <p className="mt-2.5 flex items-center justify-center gap-1 text-[11px] font-medium text-emerald-300/85">
          <Check className="h-3.5 w-3.5" aria-hidden />
          Se refleja al instante en tu gráfica
        </p>
      </form>
    );
  }

  // ── Vista principal: Pantalla 5 ("Redes Sociales") ──
  const featured = recs[0];
  const totalViews = metrics.reduce((sum, m) => sum + (Number(m.views) || 0), 0);
  const totalFollowers = metrics.reduce((sum, m) => sum + (Number(m.followers) || 0), 0);
  const viewsSeries = metrics
    .slice()
    .reverse()
    .map((m) => Number(m.views) || 0);
  const followersSeries = metrics
    .slice()
    .reverse()
    .map((m) => Number(m.followers) || 0);
  const viewsPath = buildChartPath(viewsSeries, 320, 90);
  const followersPath = buildChartPath(followersSeries, 320, 90);

  return (
    <div className="mx-auto w-full max-w-md pb-24">
      <h1 className="mb-5 font-display text-2xl font-extrabold text-white">Redes Sociales</h1>

      {/* Cuentas conectadas (tocar abre "Vincular cuentas") */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSubView('accounts')}
          className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 text-left backdrop-blur-xl transition hover:border-white/25"
        >
          <div className="flex items-center justify-between">
            <span className="text-lg font-black text-white">♪</span>
            <ExternalLink className="h-3.5 w-3.5 text-white/40" aria-hidden />
          </div>
          <p className="mt-2 text-sm font-bold text-white">TikTok</p>
          <p className="truncate text-[11px] text-white/50">{tiktok.handle || '@llamago.bo'}</p>
          <span
            className={`mt-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              tiktok.connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-white/50'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tiktok.connected ? 'bg-emerald-400' : 'bg-white/35'}`} />
            {tiktok.connected ? 'Conectada' : 'Sin vincular'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('accounts')}
          className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 text-left backdrop-blur-xl transition hover:border-white/25"
        >
          <div className="flex items-center justify-between">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-sky-500 text-xs font-black text-white">f</span>
            <ExternalLink className="h-3.5 w-3.5 text-white/40" aria-hidden />
          </div>
          <p className="mt-2 text-sm font-bold text-white">Facebook</p>
          <p className="truncate text-[11px] text-white/50">{facebook.handle || 'LlamaGO Bolivia'}</p>
          <span
            className={`mt-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              facebook.connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-white/50'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${facebook.connected ? 'bg-emerald-400' : 'bg-white/35'}`} />
            {facebook.connected ? 'Conectada' : 'Sin vincular'}
          </span>
        </button>
      </section>

      {/* Recomendaciones automáticas (Auto · 72h, 0 tokens) + acceso a Publicaciones */}
      <section className="mt-4 rounded-[24px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView('posts')}
            className="text-left text-sm font-bold text-white hover:text-[#FFD84D]"
          >
            Recomendaciones
          </button>
          <span className="rounded-full bg-[#FFC61A]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#FFD84D]">
            Auto · 72h
          </span>
        </div>

        {featured ? (
          <div className="mt-3.5">
            <p className="text-[11px] text-white/45">Idea</p>
            <p className="mt-0.5 text-sm font-bold leading-snug text-white">{featured.hook}</p>
            <p className="mt-2.5 text-[11px] text-white/45">Hashtags</p>
            <p className="mt-0.5 text-xs text-white/80">{featured.hashtags.slice(0, 3).join(' ')}</p>

            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSubView('posts')}
                className="text-left"
              >
                <p className="text-[10px] text-white/45">Mejor hora</p>
                <p className="text-xs font-bold tabular-nums text-white">
                  {featured.bestTime.replace(' (hora Bolivia)', '')}
                </p>
              </button>
              <button
                type="button"
                onClick={() => void saveRecommendationDraft(featured)}
                disabled={savingRecId === featured.id}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-4 text-xs font-bold text-white transition hover:bg-white/[0.14] active:scale-[0.97]"
              >
                {savedRecId === featured.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden /> Guardado
                  </>
                ) : savingRecId === featured.id ? (
                  'Guardando…'
                ) : (
                  'Guardar borrador'
                )}
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-white/50">Cargando recomendaciones…</p>
        )}
      </section>

      {/* Métricas semanales (tocar abre "Cargar métricas") */}
      <button
        type="button"
        onClick={() => setSubView('metrics')}
        className="mt-4 block w-full rounded-[24px] border border-white/10 bg-[#0B1116]/75 p-4 text-left backdrop-blur-xl transition hover:border-white/25"
      >
        <p className="text-[11px] text-white/50">Métricas semanales</p>
        <p className="mt-1 text-sm font-bold tabular-nums text-white">
          Vistas {fmtCompact(totalViews)}{' '}
          <span className="font-normal text-white/40">·</span>{' '}
          <span className="text-emerald-400">Seguidores {totalFollowers > 0 ? `+${totalFollowers}` : '0'}</span>
        </p>

        <svg viewBox="0 0 320 90" className="mt-3 h-24 w-full overflow-visible" role="img" aria-label="Tendencia de vistas y seguidores">
          <defs>
            <linearGradient id="goldArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFC61A" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FFC61A" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${viewsPath} L 320 90 L 0 90 Z`} fill="url(#goldArea)" />
          <path d={viewsPath} fill="none" stroke="#FFC61A" strokeWidth="2.5" strokeLinecap="round" />
          <path d={followersPath} fill="none" stroke="#22C55E" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
        </svg>
      </button>
    </div>
  );
}
