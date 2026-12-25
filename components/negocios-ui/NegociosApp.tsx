'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Check, Home, Megaphone, Package, Sparkles, Star, Store, TrendingUp } from 'lucide-react';
import { AD_PLANS, activePlan, type AdPlan } from '@/lib/delivery';
import {
  startCallStyleOrderAlert,
  stopCallStyleOrderAlert,
} from '@/lib/negociosNative';
import { IosSpinner } from '@/components/shared/IosSpinner';
import {
  fmtBs,
  negociosApi,
  PortalAuthError,
  shortOrderCode,
  uiKindOf,
  type PortalItem,
  type PortalMeData,
  type PortalOrder,
  type TabId,
} from './types';
import {
  GOLD_BRIGHT,
  IosButton,
  IosLoadingHud,
  IosSheet,
  IosToast,
  IOS_SPRING,
  OfficialLlamaLogo,
  type IosToastData,
} from './IosPrimitives';
import { RegisterScreen } from './screens/RegisterScreen';
import { PermissionsScreen } from './screens/PermissionsScreen';
import { WaitingScreen } from './screens/WaitingScreen';
import { OrderAlertScreen } from './screens/OrderAlertScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ProductsScreen } from './screens/ProductsScreen';
import { NewProductScreen } from './screens/NewProductScreen';
import { EarningsScreen } from './screens/EarningsScreen';
import { BusinessScreen } from './screens/BusinessScreen';

const TABS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'products', label: 'Productos', icon: Package },
  { id: 'earnings', label: 'Ganancias', icon: TrendingUp },
  { id: 'business', label: 'Negocio', icon: Store },
];

const AD_WEEKS = [1, 2, 4] as const;

export function NegociosApp() {
  const [authState, setAuthState] = useState<'loading' | 'out' | 'in'>('loading');
  const [loadError, setLoadError] = useState(false);
  const [me, setMe] = useState<PortalMeData | null>(null);

  const [tab, setTab] = useState<TabId>('home');
  const [editingItem, setEditingItem] = useState<PortalItem | 'new' | null>(null);

  // Pedidos en vivo + alerta tipo llamada
  const [activeOrders, setActiveOrders] = useState<PortalOrder[]>([]);
  const [todayOrders, setTodayOrders] = useState<PortalOrder[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [ringingOrder, setRingingOrder] = useState<PortalOrder | null>(null);
  const seenOrderIdsRef = useRef<Set<string> | null>(null);

  // Estados de UI iOS
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<IosToastData | null>(null);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Publicidad opcional real
  const [adsOpen, setAdsOpen] = useState(false);
  const [adPlan, setAdPlan] = useState<AdPlan>('DESTACADO');
  const [adWeeks, setAdWeeks] = useState<number>(1);
  const [adErr, setAdErr] = useState('');
  const [adSent, setAdSent] = useState(false);
  const [adBusy, setAdBusy] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback(
    (title: string, subtitle?: string, tone: 'gold' | 'emerald' | 'coral' = 'emerald') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), title, subtitle, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
    },
    []
  );

  const handleAuthLost = useCallback(() => {
    stopCallStyleOrderAlert();
    setRingingOrder(null);
    seenOrderIdsRef.current = null;
    setMe(null);
    setAuthState('out');
  }, []);

  /** Lee el perfil del negocio y su menú desde Firestore vía /api/restaurant/me. */
  const loadMe = useCallback(async () => {
    try {
      const j = await negociosApi('/api/restaurant/me');
      if (j.ok) {
        setMe(j as PortalMeData);
        setAuthState('in');
        setLoadError(false);
      } else {
        setLoadError(true);
      }
    } catch (e) {
      if (e instanceof PortalAuthError) {
        handleAuthLost();
      } else {
        setLoadError(true);
      }
    }
  }, [handleAuthLost]);

  /** Lee pedidos en vivo desde Firestore y dispara alerta tipo llamada si llega uno nuevo. */
  const loadOrders = useCallback(async () => {
    try {
      const j = await negociosApi('/api/restaurant/report?view=orders');
      if (!j.ok) return;
      const incoming = (j.active || []) as PortalOrder[];
      const done = (j.today || []) as PortalOrder[];
      const needAlertStatuses = new Set(['PLACED', 'ACCEPTED']);
      const currentIds = new Set(incoming.map((o) => o.id));

      if (seenOrderIdsRef.current !== null) {
        const brandNew = incoming.find(
          (o) => !seenOrderIdsRef.current!.has(o.id) && needAlertStatuses.has(o.status)
        );
        if (brandNew) {
          const code = shortOrderCode(brandNew.id);
          const summary = brandNew.items.map((i) => `${i.qty}× ${i.name}`).join(', ');
          setRingingOrder(brandNew);
          startCallStyleOrderAlert(code, summary || 'Tienes un nuevo pedido en LlamaGO');
        }
      }
      seenOrderIdsRef.current = currentIds;
      setActiveOrders(incoming);
      setTodayOrders(done);
      setOrdersLoaded(true);
    } catch (e) {
      if (e instanceof PortalAuthError) handleAuthLost();
    }
  }, [handleAuthLost]);

  // Carga inicial al abrir la app
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- comprobación inicial de sesión
    void loadMe();
    return () => {
      stopCallStyleOrderAlert();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [loadMe]);

  // Sincronización automática con Firebase (pedidos cada 10 s + datos del negocio cada 60 s y al volver a primer plano)
  const restaurantStatus = me?.restaurant?.status || 'APPROVED';
  useEffect(() => {
    if (authState !== 'in' || !me) return;

    if (restaurantStatus === 'PENDING') {
      const t = window.setInterval(() => {
        if (!document.hidden) void loadMe();
      }, 25_000);
      return () => window.clearInterval(t);
    }

    void loadOrders();
    const orderTimer = window.setInterval(() => {
      if (!document.hidden) void loadOrders();
    }, 10_000);

    const meTimer = window.setInterval(() => {
      if (!document.hidden) void loadMe();
    }, 60_000);

    const onVisible = () => {
      if (!document.hidden) {
        void loadOrders();
        void loadMe();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      window.clearInterval(orderTimer);
      window.clearInterval(meTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [authState, me, restaurantStatus, loadMe, loadOrders]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMe(), loadOrders()]);
    setRefreshing(false);
    notify('Sincronizado con LlamaGO', 'Datos actualizados al instante.', 'emerald');
  };

  const handleLogout = async () => {
    setLoadingMsg('Cerrando sesión…');
    await negociosApi('/api/restaurant/auth', { action: 'logout' });
    setLoadingMsg(null);
    handleAuthLost();
    notify('Sesión cerrada', undefined, 'coral');
  };

  const handleToggleOpen = async (next: boolean) => {
    setTogglingOpen(true);
    const res = await negociosApi('/api/restaurant/me', { action: 'setOpen', open: next });
    setTogglingOpen(false);
    if (!res.ok) {
      notify('No se pudo cambiar', res.error || 'Intenta de nuevo.', 'coral');
      return;
    }
    await loadMe();
    notify(
      next ? 'Negocio abierto' : 'Negocio cerrado',
      next ? 'Los clientes pueden pedirte ahora.' : 'No recibirás pedidos nuevos.',
      next ? 'emerald' : 'coral'
    );
  };

  const handleSubmitReview = async () => {
    setLoadingMsg('Enviando tu negocio…');
    const res = await negociosApi('/api/restaurant/me', { action: 'submit' });
    setLoadingMsg(null);
    if (!res.ok) {
      notify('Faltan datos', res.error || 'Revisa los campos pendientes.', 'coral');
      return;
    }
    notify('¡Enviado!', 'Revisaremos tu negocio muy pronto.', 'emerald');
    await loadMe();
  };

  const handleToggleAvailable = async (id: string, next: boolean) => {
    // Actualización optimista para fluidez iOS inmediata
    setMe((prev) =>
      prev
        ? { ...prev, items: prev.items.map((i) => (i.id === id ? { ...i, available: next } : i)) }
        : prev
    );
    const res = await negociosApi('/api/restaurant/me', { action: 'setAvailable', id, available: next });
    if (!res.ok) {
      notify('No se pudo actualizar', res.error || 'Intenta de nuevo.', 'coral');
      await loadMe();
      return;
    }
    notify(next ? 'Disponible en el menú' : 'Marcado como agotado', undefined, next ? 'emerald' : 'gold');
  };

  const handleDeleteItem = async (id: string) => {
    setLoadingMsg('Borrando producto…');
    const res = await negociosApi('/api/restaurant/me', { action: 'deleteItem', id });
    setLoadingMsg(null);
    if (!res.ok) {
      notify('No se pudo borrar', res.error || 'Intenta de nuevo.', 'coral');
      return;
    }
    notify('Producto eliminado', undefined, 'coral');
    await loadMe();
  };

  const handleSendAdRequest = async () => {
    setAdErr('');
    setAdBusy(true);
    const res = await negociosApi('/api/restaurant/me', {
      action: 'adRequest',
      plan: adPlan,
      weeks: adWeeks,
    });
    setAdBusy(false);
    if (!res.ok) {
      setAdErr(res.error || 'No se pudo enviar la solicitud.');
      return;
    }
    setAdSent(true);
    notify('Solicitud enviada', 'Te escribiremos por WhatsApp para activarlo.', 'emerald');
  };

  const goTab = (next: TabId) => {
    setEditingItem(null);
    setTab(next);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Determinar pantalla actual real según estado de Firebase
  const r = me?.restaurant;
  const needsOnboarding =
    authState === 'in' &&
    !!r &&
    (r.status === 'DRAFT' || r.status === 'REJECTED') &&
    (!r.name || !r.lat || !r.lng);
  const isWaiting = authState === 'in' && !!r && r.status === 'PENDING';
  const showTabs =
    authState === 'in' && !!r && !needsOnboarding && !isWaiting && !ringingOrder && !editingItem;

  const currentAdPlan = r ? activePlan(r) : null;
  const businessKind = uiKindOf(r);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-full w-full items-center justify-center bg-[#060608] sm:px-6 sm:py-4">
        <main className="relative z-10 flex h-full w-full max-w-[430px] flex-col overflow-hidden bg-[#0B0B0D] sm:h-[min(920px,100%)] sm:rounded-[40px] sm:border sm:border-white/12 sm:shadow-[0_28px_80px_rgba(0,0,0,0.85)]">
          {/* Dynamic Island Toast */}
          <IosToast toast={toast} onClose={() => setToast(null)} />

          {/* Loading HUD iOS */}
          <IosLoadingHud message={loadingMsg} />

          {/* Contenido principal */}
          <div
            ref={scrollRef}
            className="no-scrollbar relative flex-1 overflow-y-auto overflow-x-hidden"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {authState === 'loading' ? (
              <div className="flex min-h-full flex-col items-center justify-center gap-5 px-6 text-center">
                <OfficialLlamaLogo size={76} rounded="rounded-[22px]" />
                {loadError ? (
                  <div className="w-full max-w-[280px] space-y-4">
                    <p className="text-[15.5px] text-[#C8C8CE]">
                      No pudimos conectar con LlamaGO. Revisa tu conexión a internet.
                    </p>
                    <IosButton onClick={() => void loadMe()}>Reintentar</IosButton>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <IosSpinner size="md" color={GOLD_BRIGHT} />
                    <p className="text-[14px] font-medium text-[#8E8E96]">Conectando…</p>
                  </div>
                )}
              </div>
            ) : authState === 'out' || !me || !r ? (
              <RegisterScreen
                onAuthenticated={loadMe}
                onNotify={notify}
                onLoading={setLoadingMsg}
              />
            ) : ringingOrder ? (
              <OrderAlertScreen
                order={ringingOrder}
                onAccept={() => {
                  stopCallStyleOrderAlert();
                  const code = shortOrderCode(ringingOrder.id);
                  setRingingOrder(null);
                  notify(`Pedido ${code} en preparación`, 'Se marcará entregado al recoger.', 'emerald');
                }}
              />
            ) : needsOnboarding ? (
              <PermissionsScreen
                restaurant={r}
                onSaved={loadMe}
                onNotify={notify}
                onLoading={setLoadingMsg}
              />
            ) : isWaiting ? (
              <WaitingScreen
                ownerName={me.owner.name}
                restaurantName={r.name}
                onCheck={async () => {
                  setLoadingMsg('Revisando estado…');
                  await loadMe();
                  setLoadingMsg(null);
                  notify('Estado revisado', 'Si ya está aprobado, entrará automáticamente.', 'gold');
                }}
                onLogout={() => void handleLogout()}
              />
            ) : editingItem ? (
              <NewProductScreen
                businessKind={businessKind}
                editing={editingItem === 'new' ? null : editingItem}
                existingCategories={me.items.map((i) => i.category).filter(Boolean)}
                customCategories={r.customCategories || []}
                onCategoryAdded={(cat) => {
                  setMe((prev) =>
                    prev
                      ? {
                          ...prev,
                          restaurant: {
                            ...prev.restaurant,
                            customCategories: Array.from(
                              new Set([...(prev.restaurant.customCategories || []), cat])
                            ),
                          },
                        }
                      : prev
                  );
                }}
                onCancel={() => setEditingItem(null)}
                onSaved={async () => {
                  setEditingItem(null);
                  await loadMe();
                }}
                onLoading={setLoadingMsg}
                onNotify={notify}
              />
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="min-h-full"
                >
                  {tab === 'home' && (
                    <HomeScreen
                      restaurant={r}
                      items={me.items}
                      activeOrders={activeOrders}
                      todayOrders={todayOrders}
                      ordersLoaded={ordersLoaded}
                      togglingOpen={togglingOpen}
                      refreshing={refreshing}
                      onToggleOpen={(next) => void handleToggleOpen(next)}
                      onRefresh={() => void handleManualRefresh()}
                      onSubmitReview={() => void handleSubmitReview()}
                      onGoTab={goTab}
                      onNotify={notify}
                    />
                  )}

                  {tab === 'products' && (
                    <ProductsScreen
                      businessKind={businessKind}
                      products={me.items}
                      onToggleAvailable={(id, next) => void handleToggleAvailable(id, next)}
                      onAddNew={() => setEditingItem('new')}
                      onEdit={(p) => setEditingItem(p)}
                      onDelete={(id) => void handleDeleteItem(id)}
                    />
                  )}

                  {tab === 'earnings' && (
                    <EarningsScreen
                      onOpenAds={() => {
                        setAdSent(false);
                        setAdErr('');
                        setAdsOpen(true);
                      }}
                      onAuthLost={handleAuthLost}
                    />
                  )}

                  {tab === 'business' && (
                    <BusinessScreen
                      restaurant={r}
                      ownerPhone={me.owner.phone}
                      onChanged={loadMe}
                      onLogout={handleLogout}
                      onOpenAds={() => {
                        setAdSent(false);
                        setAdErr('');
                        setAdsOpen(true);
                      }}
                      onLoading={setLoadingMsg}
                      onNotify={notify}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>

          {/* Barra inferior glassmorphic estilo iOS */}
          <AnimatePresence>
            {showTabs && (
              <motion.nav
                initial={{ y: 72, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 72, opacity: 0 }}
                transition={IOS_SPRING}
                aria-label="Navegación principal"
                className="absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0D0D10]/85 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-2xl"
                style={{ WebkitBackdropFilter: 'blur(26px) saturate(180%)' }}
              >
                <div className="grid h-[64px] grid-cols-4 px-2">
                  {TABS.map(({ id, label, icon: Icon }) => {
                    const active = tab === id;
                    return (
                      <motion.button
                        key={id}
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        onClick={() => goTab(id)}
                        aria-current={active ? 'page' : undefined}
                        className="relative flex flex-col items-center justify-center gap-1 touch-manipulation"
                      >
                        <Icon
                          className={`h-[22px] w-[22px] transition-colors duration-200 ${
                            active ? 'text-[#F2CE72]' : 'text-[#8E8E96]'
                          }`}
                          strokeWidth={active ? 2.25 : 1.85}
                        />
                        <span
                          className={`text-[11px] tracking-[-0.01em] transition-colors duration-200 ${
                            active ? 'font-bold text-[#F2CE72]' : 'font-medium text-[#8E8E96]'
                          }`}
                        >
                          {label}
                        </span>
                        {active && (
                          <motion.span
                            layoutId="ios-tab-dot"
                            transition={IOS_SPRING}
                            className="absolute bottom-1 h-1 w-1 rounded-full bg-[#F2CE72] shadow-[0_0_8px_rgba(242,206,114,0.85)]"
                          />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.nav>
            )}
          </AnimatePresence>

          {/* Sheet real de Publicidad opcional */}
          <IosSheet open={adsOpen} onClose={() => setAdsOpen(false)} title="Publicidad opcional">
            <div className="space-y-4 pb-2">
              <p className="text-[13.5px] leading-relaxed text-[#A3A3AB]">
                Aparecer en LlamaGO es <b className="text-white">gratis siempre</b>. Si quieres
                salir primero, elige un plan y te escribimos por WhatsApp para activarlo.
              </p>

              {currentAdPlan && r && (
                <div className="rounded-[14px] border border-[#34D399]/35 bg-[#34D399]/10 px-3.5 py-2.5 text-[13px] text-[#A7F3D0]">
                  <b>Plan {AD_PLANS[currentAdPlan].label} activo</b> hasta el{' '}
                  {new Date(r.planUntilMs || 0).toLocaleDateString('es-BO', {
                    day: 'numeric',
                    month: 'long',
                  })}
                  .
                </div>
              )}

              <div className="space-y-2.5">
                {(Object.keys(AD_PLANS) as AdPlan[]).map((p) => {
                  const selected = adPlan === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAdPlan(p)}
                      className={`w-full rounded-[18px] border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-[#E5B84B] bg-[#E5B84B]/12'
                          : 'border-white/10 bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[15.5px] font-bold text-white">
                          {p === 'PREMIUM' ? (
                            <Sparkles className="h-4.5 w-4.5 text-[#F2CE72]" />
                          ) : (
                            <Star className="h-4.5 w-4.5 text-[#F2CE72]" />
                          )}
                          {AD_PLANS[p].label}
                        </span>
                        <span className="text-[16px] font-extrabold text-[#F2CE72]">
                          {fmtBs(AD_PLANS[p].weekly)}/sem
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12.5px] text-[#B8B8C0]">{AD_PLANS[p].perks}</p>
                    </button>
                  );
                })}
              </div>

              <div>
                <p className="mb-2 text-[13px] font-semibold text-white">¿Cuántas semanas?</p>
                <div className="grid grid-cols-3 gap-2">
                  {AD_WEEKS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setAdWeeks(w)}
                      className={`h-10 rounded-[12px] text-[13.5px] font-bold ${
                        adWeeks === w
                          ? 'bg-[#F2CE72] text-[#0B0B0D]'
                          : 'border border-white/10 bg-white/[0.04] text-white/80'
                      }`}
                    >
                      {w} {w === 1 ? 'sem.' : 'sems.'}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-[14.5px] text-white">
                  Total:{' '}
                  <b className="text-[#F2CE72]">{fmtBs(AD_PLANS[adPlan].weekly * adWeeks)}</b>
                </p>
              </div>

              {adErr && <p className="text-[13px] font-medium text-[#FCA5A5]">{adErr}</p>}

              {adSent ? (
                <div className="rounded-[16px] border border-[#34D399]/35 bg-[#34D399]/10 p-3.5 text-[13.5px] text-[#A7F3D0]">
                  <p className="flex items-center gap-1.5 font-bold">
                    <Check className="h-4 w-4" /> ¡Recibimos tu solicitud!
                  </p>
                  <p className="mt-1">
                    Te escribiremos por WhatsApp al +591 {r?.phone || me?.owner.phone} para
                    coordinar y activar tu plan.
                  </p>
                </div>
              ) : (
                <IosButton
                  onClick={() => void handleSendAdRequest()}
                  disabled={adBusy || (r?.status !== undefined && r.status !== 'APPROVED')}
                >
                  <Megaphone className="h-4.5 w-4.5" /> Solicitar este plan
                </IosButton>
              )}
            </div>
          </IosSheet>
        </main>
      </div>
    </MotionConfig>
  );
}
