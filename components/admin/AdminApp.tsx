'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, Eraser, Flame, LayoutDashboard, LogOut, MapPin, MessageCircle, Bug, Radio, Share2, ShieldCheck, Store, Tag, Trophy, UserX, UtensilsCrossed } from 'lucide-react';
import { ADMIN_COLLECTIONS, GROUP_LABELS, type CollectionGroupId, findCollection } from '@/lib/adminCollections';
import { canAccessSection, notifyNativeSessionLogout, notifyNativeSessionReady, resolveSafeSection, type ClientRole } from '@/lib/adminBridge';
import { AdminLogin, type LoginSession } from './AdminLogin';
import { CollectionView } from './CollectionView';
import { Overview } from './Overview';
import { ManagerOverview } from './ManagerOverview';
import { SocialHub } from './SocialHub';
import { RestrictedAccess } from './RestrictedAccess';
import { UrgentAlertOverlay } from './UrgentAlertOverlay';
import { DeliveryManager } from './DeliveryManager';
import { RestaurantRequests } from './RestaurantRequests';
import { PlacesManager } from './PlacesManager';
import { DemandManager } from './DemandManager';
import { RewardsManager } from './RewardsManager';
import { FaresManager } from './FaresManager';
import { UnfinishedDrivers } from './UnfinishedDrivers';
import { MessagesCenter } from './MessagesCenter';
import { LiveMapView } from './LiveMapView';
import { ErrorsView } from './ErrorsView';
import { PlayReadinessView } from './PlayReadinessView';
import { WhatsAppInbox, type WhatsAppChatSummary } from './WhatsAppInbox';
import type { Names } from './ui';

type Session = 'checking' | 'out' | 'in';

export function AdminApp() {
  const [session, setSession] = useState<Session>('checking');
  const [userSession, setUserSession] = useState<LoginSession | null>(null);
  const [configured, setConfigured] = useState(true);
  const [managerConfigured, setManagerConfigured] = useState(true);
  const [view, setView] = useState<string>('overview');
  const [waInitialPhone, setWaInitialPhone] = useState<string>('');
  const [urgentAlert, setUrgentAlert] = useState<{ phone: string; name: string; mins: number } | null>(null);
  const [snoozedUntilMs, setSnoozedUntilMs] = useState<number>(0);
  const [names, setNames] = useState<Names>({});
  const [counts, setCounts] = useState<Record<string, number | null>>({});

  const role: ClientRole = userSession?.role ?? 'ADMIN';
  const isManager = role === 'MANAGER';

  const checkSession = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/login', { cache: 'no-store' });
      const j = await r.json();
      setConfigured(Boolean(j.configured));
      setManagerConfigured(Boolean(j.managerConfigured));
      if (j.ok && j.session) {
        setUserSession(j.session as LoginSession);
        setSession('in');
        notifyNativeSessionReady(j.session.role, j.session.user);
      } else {
        setUserSession(null);
        setSession('out');
      }
    } catch {
      setSession('out');
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- comprobar la sesión al abrir
  useEffect(() => { checkSession(); }, [checkSession]);

  // Si el servidor responde vacío o con error (p. ej. Firestore sin cuota del día), en vez del críptico
  // «Unexpected end of JSON input» devolvemos un JSON con el motivo para que cada pantalla lo muestre.
  useEffect(() => {
    const orig = window.fetch;
    window.fetch = async (...args) => {
      const url = String(args[0] instanceof Request ? args[0].url : args[0]);
      const res = await orig(...args);
      if (!url.includes('/api/admin') || res.status === 401 || res.headers.get('content-type')?.includes('text/event-stream')) return res;
      if (res.ok && res.headers.get('content-type')?.includes('json')) return res;
      const text = await res.clone().text().catch(() => '');
      try { JSON.parse(text); return res; } catch { /* no es JSON */ }
      const quota = res.status >= 500;
      return new Response(JSON.stringify({ ok: false, error: quota ? 'El servidor no pudo leer la base de datos (probablemente se acabó la cuota gratis de Firestore de hoy). Se renueva a las 04:00 hora de Bolivia.' : `Error ${res.status}` }), { status: res.status, headers: { 'Content-Type': 'application/json' } });
    };
    return () => { window.fetch = orig; };
  }, []);

  // La vista actual vive en la URL (#users) para poder recargar o compartir el enlace.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace('#', '');
      setView(h && (h === 'social' || h === 'whatsapp' || h === 'playtest' || h === 'delivery' || h === 'places' || h === 'demand' || h === 'rewards' || h === 'fares' || h === 'unfinished' || h === 'messages' || h === 'livemap' || h === 'errors' || h === 'requests' || findCollection(h)) ? h : 'overview');
    };
    read();
    window.addEventListener('hashchange', read);
    window.addEventListener('popstate', read);
    return () => {
      window.removeEventListener('hashchange', read);
      window.removeEventListener('popstate', read);
    };
  }, []);

  const go = useCallback((id: string) => {
    window.history.pushState(null, '', id === 'overview' ? window.location.pathname : `#${id}`);
    setView(id);
  }, []);

  // Puente desde la app Android Flutter (al tocar una notificación push)
  useEffect(() => {
    window.__llamagoNavigate = (hash: string) => go(resolveSafeSection(role, hash));
    window.__llamagoOpenWhatsAppChat = (phone: string) => {
      setWaInitialPhone(phone);
      go('whatsapp');
    };
    return () => {
      delete window.__llamagoNavigate;
      delete window.__llamagoOpenWhatsAppChat;
    };
  }, [go, role]);

  const handleChatsUpdate = useCallback(
    (list: WhatsAppChatSummary[]) => {
      if (Date.now() < snoozedUntilMs) return;
      const urgent = list.find(
        (c) =>
          c.needsHumanSinceMs &&
          (c.lastAdminAtMs || 0) < c.needsHumanSinceMs &&
          Date.now() - c.needsHumanSinceMs >= 5 * 60_000,
      );
      if (urgent && urgent.needsHumanSinceMs) {
        setUrgentAlert({
          phone: urgent.phone,
          name: urgent.name,
          mins: Math.max(5, Math.floor((Date.now() - urgent.needsHumanSinceMs) / 60_000)),
        });
      } else {
        setUrgentAlert(null);
      }
    },
    [snoozedUntilMs],
  );

  const loggedOut = useCallback(() => {
    setUserSession(null);
    setSession('out');
  }, []);

  // Nombres de personas y conteos: solo para ADMIN (Eric no consulta colecciones).
  useEffect(() => {
    if (session !== 'in' || isManager) return;
    let stop = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const [n, s] = await Promise.all([
          fetch('/api/admin/names', { cache: 'no-store' }),
          fetch('/api/admin/summary', { cache: 'no-store' }),
        ]);
        if (n.status === 401 || s.status === 401) return loggedOut();
        const nj = await n.json();
        const sj = await s.json();
        if (!stop && nj.ok) setNames(nj.names);
        if (!stop && sj.ok) setCounts(sj.counts);
      } catch {}
    };
    load();
    const t = setInterval(load, 30_000);
    document.addEventListener('visibilitychange', load);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [session, isManager, loggedOut]);

  const [cleanMsg, setCleanMsg] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [confirmClean, setConfirmClean] = useState(false);

  const cleanup = async () => {
    setCleaning(true);
    setConfirmClean(false);
    try {
      const r = await fetch('/api/admin/cleanup', { method: 'POST' });
      const j = await r.json();
      if (r.status === 401) return loggedOut();
      if (!j.ok) throw new Error(j.error || 'Error');
      const { offlineDrivers: a, abandonedRides: b, closedRequests: c } = j.result;
      setCleanMsg(
        a + b + c === 0
          ? 'Todo estaba en orden: no había nada que limpiar.'
          : `Listo: ${a} conductor(es) desconectado(s), ${b} pedido(s) abandonado(s) cerrado(s) y ${c} copia(s) vieja(s) quitada(s).`
      );
    } catch {
      setCleanMsg('No se pudo limpiar. Intenta de nuevo.');
    } finally {
      setCleaning(false);
      setTimeout(() => setCleanMsg(null), 8000);
    }
  };

  const logout = async () => {
    notifyNativeSessionLogout();
    await fetch('/api/admin/login', { method: 'DELETE' });
    setUserSession(null);
    setSession('out');
  };

  if (session === 'checking') {
    return <div className="grid min-h-full place-items-center bg-[#05080B] text-text-secondary">Cargando…</div>;
  }
  if (session === 'out') {
    return (
      <AdminLogin
        configured={configured}
        managerConfigured={managerConfigured}
        onSuccess={(s) => {
          setUserSession(s);
          setSession('in');
          if (s.role === 'MANAGER' && !canAccessSection('MANAGER', view)) go('whatsapp');
        }}
      />
    );
  }

  const current = view === 'overview' || view === 'social' || view === 'whatsapp' || view === 'playtest' || view === 'delivery' || view === 'places' || view === 'demand' || view === 'rewards' || view === 'fares' || view === 'unfinished' || view === 'messages' || view === 'errors' || view === 'livemap' || view === 'requests' ? null : findCollection(view) ?? null;
  const groups = (Object.keys(GROUP_LABELS) as CollectionGroupId[]).map((g) => ({
    id: g,
    items: ADMIN_COLLECTIONS.filter((c) => c.group === g),
  }));

  const navBtn = (id: string, label: string, count?: number | null, icon?: boolean) => {
    const active = view === id;
    return (
      <button
        key={id}
        onClick={() => go(id)}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-[15px] transition-colors ${
          active ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'
        }`}
      >
        <span className="flex items-center gap-2">{icon && <LayoutDashboard className="h-4 w-4" aria-hidden />}{label}</span>
        {typeof count === 'number' && <span className="text-sm tabular-nums text-text-secondary">{count}</span>}
      </button>
    );
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/10 bg-background/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="flex items-center gap-3">
          <img src="/wordmark.png" alt="LlamaGO" className="h-11 w-auto" />
          <p className="font-display text-lg font-extrabold italic"><span className="ml-1 hidden font-sans text-sm font-semibold not-italic text-text-secondary sm:inline">Panel de administración</span></p>
        </div>
        <div className="flex items-center gap-2">
          {!isManager && (
            <button
              onClick={() => setConfirmClean(true)}
              disabled={cleaning}
              className="flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3.5 text-sm font-semibold text-text-secondary hover:text-white disabled:opacity-50"
            >
              <Eraser className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">{cleaning ? 'Limpiando…' : 'Limpiar datos viejos'}</span>
            </button>
          )}
          <button onClick={logout} className="flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3.5 text-sm font-semibold text-text-secondary hover:text-white">
            <LogOut className="h-4 w-4" aria-hidden /> Salir
          </button>
        </div>
      </header>

      {confirmClean && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-5" role="dialog" aria-modal="true" aria-label="Limpiar datos viejos">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface p-6">
            <h2 className="font-display text-lg font-extrabold">¿Limpiar datos viejos?</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-text-secondary">
              Desconecta a los conductores que dejaron de dar señal, cancela los pedidos abandonados hace horas y quita las copias de viajes que ya terminaron.
              <strong className="font-semibold text-white"> No borra usuarios, historial, mensajes ni dinero.</strong>
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirmClean(false)} className="h-11 rounded-xl border border-white/10 px-4 text-sm font-semibold">Cancelar</button>
              <button onClick={cleanup} className="h-11 rounded-xl bg-gold-primary px-4 text-sm font-black text-background">Limpiar ahora</button>
            </div>
          </div>
        </div>
      )}
      {cleanMsg && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl border border-white/10 bg-surface px-4 py-3 text-sm shadow-[0_12px_32px_-8px_rgba(0,0,0,0.8)]">
          {cleanMsg}
        </div>
      )}

      {/* Navegación en teléfono: tira superior solo para Admin (Manager usa la barra flotante inferior) */}
      {!isManager && (
        <nav aria-label="Secciones" className="no-scrollbar flex gap-2 overflow-x-auto border-b border-white/10 px-4 py-2.5 md:hidden">
          {[{ id: 'overview', label: 'Resumen' }, { id: 'whatsapp', label: 'WhatsApp' }, { id: 'social', label: 'Redes' }, { id: 'playtest', label: 'Prueba Play Store' }, { id: 'delivery', label: 'Restaurantes, tiendas y menú' }, { id: 'requests', label: 'Negocios nuevos' }, { id: 'places', label: 'Lugares' }, { id: 'demand', label: 'Demanda' }, { id: 'rewards', label: 'Recompensas' }, { id: 'fares', label: 'Tarifas' }, { id: 'livemap', label: 'Mapa en vivo' }, { id: 'errors', label: 'Errores de la app' }, { id: 'messages', label: 'Mensajes y pedidos' }, { id: 'unfinished', label: 'Sin terminar verificación' }, ...ADMIN_COLLECTIONS].map((c) => (
            <button
              key={c.id}
              onClick={() => go(c.id)}
              aria-current={view === c.id ? 'page' : undefined}
              className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${view === c.id ? 'bg-gold-primary text-background' : 'border border-white/10 text-white/80'}`}
            >
              {c.label}
            </button>
          ))}
        </nav>
      )}

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Secciones" className="hidden w-64 shrink-0 overflow-y-auto border-r border-white/10 px-3 py-5 md:block">
          {navBtn('overview', 'Resumen', undefined, true)}
          <button onClick={() => go('whatsapp')} aria-current={view === 'whatsapp' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'whatsapp' ? 'bg-emerald-500/15 font-bold text-emerald-300' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <MessageCircle className="h-4 w-4 text-emerald-400" aria-hidden /> WhatsApp en vivo
          </button>
          <button onClick={() => go('social')} aria-current={view === 'social' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'social' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <Share2 className="h-4 w-4 text-gold-primary" aria-hidden /> Redes Sociales
          </button>
          {!isManager && (
          <>
          <button onClick={() => go('playtest')} aria-current={view === 'playtest' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'playtest' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <ShieldCheck className="h-4 w-4" aria-hidden /> Prueba Play Store
          </button>
          <button onClick={() => go('rewards')} aria-current={view === 'rewards' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'rewards' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <Trophy className="h-4 w-4" aria-hidden /> Recompensas
          </button>
          <button onClick={() => go('fares')} aria-current={view === 'fares' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'fares' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <Tag className="h-4 w-4" aria-hidden /> Tarifas
          </button>
          <button onClick={() => go('errors')} aria-current={view === 'errors' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'errors' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <Bug className="h-4 w-4" aria-hidden /> Errores de la app
          </button>
          <button onClick={() => go('livemap')} aria-current={view === 'livemap' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'livemap' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <Radio className="h-4 w-4" aria-hidden /> Mapa en vivo
          </button>
          <button onClick={() => go('messages')} aria-current={view === 'messages' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'messages' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <BellRing className="h-4 w-4" aria-hidden /> Mensajes y pedidos
          </button>
          <button onClick={() => go('unfinished')} aria-current={view === 'unfinished' ? 'page' : undefined}
            className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'unfinished' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
            <UserX className="h-4 w-4" aria-hidden /> Sin terminar verificación
          </button>
          {groups.map((g) => (
            <div key={g.id} className="mt-6">
              <p className="px-3 pb-1.5 text-xs font-semibold text-text-secondary">{GROUP_LABELS[g.id]}</p>
              {g.id === 'delivery' && (
                <button onClick={() => go('delivery')} aria-current={view === 'delivery' ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'delivery' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
                  <UtensilsCrossed className="h-4 w-4" aria-hidden /> Restaurantes, tiendas y menú
                </button>
              )}
              {g.id === 'delivery' && (
                <button onClick={() => go('requests')} aria-current={view === 'requests' ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'requests' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
                  <Store className="h-4 w-4" aria-hidden /> Negocios nuevos
                </button>
              )}
              {g.id === 'delivery' && (
                <button onClick={() => go('places')} aria-current={view === 'places' ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'places' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
                  <MapPin className="h-4 w-4" aria-hidden /> Lugares del buscador
                </button>
              )}
              {g.id === 'delivery' && (
                <button onClick={() => go('demand')} aria-current={view === 'demand' ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] transition-colors ${view === 'demand' ? 'bg-gold-primary/15 font-bold text-gold-light' : 'text-white/80 hover:bg-white/[0.05]'}`}>
                  <Flame className="h-4 w-4" aria-hidden /> Demanda y zonas calientes
                </button>
              )}
              {g.items.map((c) => navBtn(c.id, c.label, counts[c.id]))}
            </div>
          ))}
          </>
          )}
        </nav>

        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
          {isManager && !canAccessSection('MANAGER', view) ? (
            <RestrictedAccess
              onGoWhatsApp={() => go('whatsapp')}
              onGoOverview={() => go('overview')}
            />
          ) : view === 'social' ? (
            <SocialHub onUnauthorized={loggedOut} />
          ) : view === 'whatsapp' ? (
            <WhatsAppInbox
              role={role}
              initialPhone={waInitialPhone}
              onChatsUpdate={handleChatsUpdate}
              onUnauthorized={loggedOut}
            />
          ) : view === 'playtest' ? (
            <PlayReadinessView onUnauthorized={loggedOut} />
          ) : view === 'delivery' ? (
            <DeliveryManager onUnauthorized={loggedOut} />
          ) : view === 'requests' ? (
            <RestaurantRequests onUnauthorized={loggedOut} />
          ) : view === 'places' ? (
            <PlacesManager onUnauthorized={loggedOut} />
          ) : view === 'demand' ? (
            <DemandManager onUnauthorized={loggedOut} />
          ) : view === 'rewards' ? (
            <RewardsManager onUnauthorized={loggedOut} />
          ) : view === 'fares' ? (
            <FaresManager onUnauthorized={loggedOut} />
          ) : view === 'errors' ? (
            <ErrorsView onUnauthorized={loggedOut} />
          ) : view === 'livemap' ? (
            <LiveMapView onUnauthorized={loggedOut} />
          ) : view === 'messages' ? (
            <MessagesCenter onUnauthorized={loggedOut} />
          ) : view === 'unfinished' ? (
            <UnfinishedDrivers onUnauthorized={loggedOut} />
          ) : current ? (
            <CollectionView key={current.id} cfg={current} names={names} onUnauthorized={loggedOut} />
          ) : isManager ? (
            <ManagerOverview
              userName={userSession?.name || 'Eric'}
              onOpenChat={(phone) => {
                setWaInitialPhone(phone);
                go('whatsapp');
              }}
              onUnauthorized={loggedOut}
            />
          ) : (
            <Overview names={names} onOpen={go} onUnauthorized={loggedOut} />
          )}
        </main>
      </div>

      {/* Barra inferior flotante estilo iOS (móvil) */}
      <nav
        aria-label="Navegación principal móvil"
        className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-[#0B1116]/85 px-2.5 py-1.5 backdrop-blur-2xl shadow-[0_16px_40px_rgba(0,0,0,0.75)] md:hidden"
      >
        {[
          { id: 'overview', label: 'Resumen', icon: LayoutDashboard },
          { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
          { id: 'social', label: 'Redes', icon: Share2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#FFC61A]/15 text-[#FFD84D]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Pantalla 6: Alerta Urgente tipo llamada si hay chat sin responder ≥ 5 min */}
      {urgentAlert && (
        <UrgentAlertOverlay
          clientName={urgentAlert.name}
          minutesWaiting={urgentAlert.mins}
          onRespond={() => {
            setWaInitialPhone(urgentAlert.phone);
            setUrgentAlert(null);
            go('whatsapp');
          }}
          onSnooze={() => {
            setSnoozedUntilMs(Date.now() + 5 * 60_000);
            setUrgentAlert(null);
          }}
        />
      )}
    </div>
  );
}
