'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  Bike,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  Send,
  Store,
} from 'lucide-react';
import { missingForSubmit } from '@/lib/business';
import {
  hasAlertsPermission,
  playTestOrderChime,
  requestAlertsPermission,
} from '@/lib/negociosNative';
import {
  BUSINESS_UI_PRESETS,
  fmtBs,
  formatAgo,
  shortOrderCode,
  uiKindOf,
  type PortalItem,
  type PortalOrder,
  type PortalRestaurant,
  type TabId,
} from '../types';
import {
  IosButton,
  IosSheet,
  IosSwitch,
  IOS_SPRING,
  OfficialLlamaLogo,
} from '../IosPrimitives';

export function HomeScreen({
  restaurant,
  items,
  activeOrders,
  todayOrders,
  ordersLoaded,
  togglingOpen,
  refreshing,
  onToggleOpen,
  onRefresh,
  onSubmitReview,
  onGoTab,
  onNotify,
}: {
  restaurant: PortalRestaurant;
  items: PortalItem[];
  activeOrders: PortalOrder[];
  todayOrders: PortalOrder[];
  ordersLoaded: boolean;
  togglingOpen: boolean;
  refreshing: boolean;
  onToggleOpen: (next: boolean) => void;
  onRefresh: () => void;
  onSubmitReview: () => void;
  onGoTab: (tab: TabId) => void;
  onNotify: (title: string, subtitle?: string, tone?: 'gold' | 'emerald' | 'coral') => void;
}) {
  const [selectedOrder, setSelectedOrder] = useState<PortalOrder | null>(null);
  const [alertsActive, setAlertsActive] = useState(() => hasAlertsPermission());

  const kind = uiKindOf(restaurant);
  const preset = BUSINESS_UI_PRESETS[kind];
  const isApproved = !restaurant.status || restaurant.status === 'APPROVED';
  const missing = isApproved ? [] : missingForSubmit(restaurant, items.length);

  const deliveredToday = todayOrders.filter((o) => o.status === 'DELIVERED');
  const salesToday = deliveredToday.reduce((sum, o) => sum + (Number(o.subtotal) || 0), 0);

  const handleTestAlerts = async () => {
    const res = await requestAlertsPermission();
    playTestOrderChime();
    if (res === 'granted' || res === 'unsupported') {
      setAlertsActive(true);
      onNotify(
        'Alertas listas',
        'Cuando llegue un pedido sonará el aviso tipo llamada.',
        'emerald'
      );
    } else {
      onNotify(
        'Notificaciones bloqueadas',
        'Actívalas en los ajustes del teléfono para escuchar los pedidos.',
        'coral'
      );
    }
  };

  return (
    <div className="px-5 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Header del negocio */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-3">
          {restaurant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={restaurant.logoUrl}
              alt={restaurant.name || 'Mi negocio'}
              className="h-12 w-12 shrink-0 rounded-[14px] border border-[#E5B84B]/25 object-cover shadow-md"
            />
          ) : (
            <OfficialLlamaLogo size={48} rounded="rounded-[14px]" />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[19px] font-bold tracking-[-0.02em] text-white">
              {restaurant.name || 'Mi negocio'}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium text-[#A3A3AB]">
              <span
                className={`h-2 w-2 rounded-full transition-colors ${
                  isApproved && restaurant.open ? 'bg-[#34D399]' : 'bg-[#7A7A82]'
                }`}
              />
              {preset.label} ·{' '}
              {!isApproved ? 'En preparación' : restaurant.open ? 'Abierto' : 'Cerrado'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={onRefresh}
            aria-label="Actualizar datos"
            className="grid h-10 w-10 place-items-center rounded-[12px] border border-white/10 bg-[#17171C] text-white/80"
          >
            <RefreshCw className={`h-4.5 w-4.5 ${refreshing ? 'animate-spin text-[#F2CE72]' : ''}`} />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={handleTestAlerts}
            className="flex shrink-0 flex-col items-center gap-0.5"
            aria-label="Comprobar alertas de pedidos"
          >
            <span className="relative grid h-10 w-10 place-items-center rounded-[12px] border border-white/12 bg-[#17171C] text-white">
              <Bell className="h-4.5 w-4.5" />
              <span
                className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[#0B0B0D] ${
                  alertsActive ? 'bg-[#34D399]' : 'bg-[#E5B84B]'
                }`}
              />
            </span>
            <span className="text-[10px] font-medium text-[#9A9AA2]">
              {alertsActive ? 'Alertas OK' : 'Activar'}
            </span>
          </motion.button>
        </div>
      </header>

      {/* Aviso de bienvenida exclusivo para el revisor de Google Play */}
      {restaurant.id === 'rest-demo-google-play' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={IOS_SPRING}
          className="mt-4 rounded-[18px] border border-[#E5B84B]/50 bg-[#E5B84B]/12 px-4 py-3 text-[13px] leading-snug text-[#FDE68A]"
        >
          <p className="font-bold text-[#F2CE72]">¡Bienvenido, Revisor de Google Play!</p>
          <p className="mt-0.5 text-white/85">
            Esta es una cuenta demo exclusiva con datos de ejemplo para explorar todo el panel sin
            afectar negocios reales.
          </p>
        </motion.div>
      )}

      {/* Si es borrador o rechazado: tarjeta guiada para publicar en LlamaGO */}
      {!isApproved ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={IOS_SPRING}
          className="mt-5 rounded-[24px] border border-[#E5B84B]/50 bg-gradient-to-br from-[#2B2311] to-[#141418] p-5"
        >
          <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#F2CE72]">
            {restaurant.status === 'REJECTED' ? 'Corrección necesaria' : 'Casi listo para vender'}
          </p>
          <h2 className="mt-1.5 text-[22px] font-bold tracking-[-0.02em] text-white">
            Publica tu negocio en LlamaGO
          </h2>
          {restaurant.rejectReason && (
            <p className="mt-2 flex items-start gap-2 rounded-xl bg-[#F87171]/15 px-3 py-2 text-[13.5px] text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{restaurant.rejectReason}</span>
            </p>
          )}
          {missing.length > 0 ? (
            <>
              <p className="mt-2 text-[14px] text-[#C8C8CE]">
                Antes de enviar a revisión, te falta completar:
              </p>
              <ul className="mt-3 space-y-1.5 text-[14px] text-white/90">
                {missing.map((m) => (
                  <li key={m} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F2CE72]" />
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <IosButton
                  variant="ghost"
                  onClick={() => onGoTab('products')}
                  className="!h-11 !rounded-[14px] !text-[14px]"
                >
                  Subir productos
                </IosButton>
                <IosButton
                  variant="ghost"
                  onClick={() => onGoTab('business')}
                  className="!h-11 !rounded-[14px] !text-[14px]"
                >
                  Fotos y datos
                </IosButton>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-[14px] text-[#D4D4D8]">
                ¡Ya completaste todo! Toca el botón para enviarlo y aparecer en LlamaGO.
              </p>
              <div className="mt-4">
                <IosButton onClick={onSubmitReview}>
                  <Send className="h-4.5 w-4.5" /> Enviar para publicación
                </IosButton>
              </div>
            </>
          )}
        </motion.section>
      ) : (
        /* Tarjeta protagonista ABIERTO / CERRADO */
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={IOS_SPRING}
          className={`mt-5 rounded-[24px] border p-5 transition-colors duration-300 ${
            restaurant.open
              ? 'border-[#34D399]/50 bg-gradient-to-br from-[#0F2A22] to-[#0D1E19] shadow-[0_12px_34px_rgba(16,185,129,0.12)]'
              : 'border-white/12 bg-[#141418]'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-medium text-[#C8C8CE]">Tu negocio está</p>
              <motion.p
                key={restaurant.open ? 'open' : 'closed'}
                initial={{ opacity: 0.4, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={`mt-0.5 text-[40px] font-extrabold leading-none tracking-[-0.03em] ${
                  restaurant.open ? 'text-[#34D399]' : 'text-white/85'
                }`}
              >
                {restaurant.open ? 'ABIERTO' : 'CERRADO'}
              </motion.p>
            </div>
            <div className={togglingOpen ? 'pointer-events-none opacity-60' : ''}>
              <IosSwitch
                checked={!!restaurant.open}
                onChange={onToggleOpen}
                label="Estado del negocio"
                size="lg"
              />
            </div>
          </div>
          <p className="mt-4 flex items-center gap-2 text-[13.5px] font-medium text-[#D5E6DF]">
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${
                restaurant.open ? 'text-[#34D399]' : 'text-[#8E8E96]'
              }`}
            />
            {restaurant.open
              ? 'Los clientes pueden pedirte ahora.'
              : 'No recibirás pedidos hasta que vuelvas a abrir.'}
          </p>
        </motion.section>
      )}

      {/* Pedidos en curso */}
      <section className="mt-7">
        <div className="mb-3.5 flex items-center gap-2.5">
          <h2 className="text-[19px] font-bold tracking-[-0.02em] text-white">Pedidos en curso</h2>
          <span className="grid h-6 min-w-[24px] place-items-center rounded-full bg-white/10 px-2 text-[12px] font-bold text-[#D4D4D8]">
            {activeOrders.length}
          </span>
        </div>

        {!ordersLoaded ? (
          <div className="rounded-[20px] border border-white/8 bg-[#141418] p-5 text-center text-[14px] text-[#8E8E96]">
            Cargando pedidos en vivo…
          </div>
        ) : activeOrders.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-white/12 bg-[#111115] p-6 text-center">
            <Store className="mx-auto mb-2.5 h-8 w-8 text-[#7E7E85]" />
            <p className="text-[15.5px] font-semibold text-white">No hay pedidos por ahora</p>
            <p className="mt-1 text-[13px] leading-snug text-[#8E8E96]">
              Cuando llegue uno, sonará la alerta tipo llamada automáticamente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activeOrders.map((order, idx) => {
              const picked = order.status === 'PICKED_UP' || order.status === 'DELIVERED';
              const summary = order.items.map((i) => `${i.qty}× ${i.name}`).join(', ');
              const detail =
                order.status === 'PLACED'
                  ? 'Buscando repartidor para recoger…'
                  : order.status === 'ACCEPTED'
                  ? `${order.driverName || 'El repartidor'} viene en camino a recoger.`
                  : `${order.driverName || 'El repartidor'} ya se lo llevó. No necesitas hacer nada.`;

              return (
                <motion.article
                  key={order.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...IOS_SPRING, delay: idx * 0.05 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => setSelectedOrder(order)}
                  className={`cursor-pointer rounded-[20px] border p-4 ${
                    !picked
                      ? 'border-[#E5B84B]/70 bg-[#141418] shadow-[0_10px_28px_rgba(229,184,75,0.08)]'
                      : 'border-white/10 bg-[#141418]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[15.5px] font-bold text-white">
                      Pedido {shortOrderCode(order.id)}{' '}
                      <span className="text-[13.5px] font-normal text-[#9A9AA2]">
                        · {formatAgo(order.createdAtMs)}
                      </span>
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        !picked
                          ? 'bg-[#E5B84B]/18 text-[#F2CE72]'
                          : 'bg-[#34D399]/16 text-[#34D399]'
                      }`}
                    >
                      {!picked ? 'Preparando' : 'Recogido automático'}
                    </span>
                  </div>

                  <p className="mt-2.5 line-clamp-2 text-[15px] font-medium text-white/90">
                    {summary}
                  </p>
                  <div className="my-3 h-px bg-white/[0.07]" />
                  <p
                    className={`flex items-center gap-2 text-[13px] font-medium ${
                      !picked ? 'text-[#E5B84B]' : 'text-[#9A9AA2]'
                    }`}
                  >
                    {!picked ? (
                      <Bike className="h-4 w-4 shrink-0" />
                    ) : (
                      <PackageCheck className="h-4 w-4 shrink-0 text-[#9A9AA2]" />
                    )}
                    <span className="truncate">{detail}</span>
                  </p>
                </motion.article>
              );
            })}
          </div>
        )}
      </section>

      {/* Hoy */}
      <section className="mt-7">
        <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em] text-white">Hoy</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-[20px] border border-white/10 bg-[#141418] p-4">
            <p className="text-[13.5px] text-[#9A9AA2]">Vendiste</p>
            <p className="mt-1 text-[26px] font-extrabold tracking-[-0.03em] text-[#F2CE72]">
              {fmtBs(salesToday)}
            </p>
          </div>
          <div className="rounded-[20px] border border-white/10 bg-[#141418] p-4">
            <p className="text-[13.5px] text-[#9A9AA2]">Entregados</p>
            <p className="mt-1 text-[26px] font-extrabold tracking-[-0.03em] text-white">
              {deliveredToday.length}
            </p>
          </div>
        </div>

        {todayOrders.length > 0 && (
          <div className="mt-3 space-y-2">
            {todayOrders.slice(0, 8).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedOrder(o)}
                className="flex w-full items-center justify-between rounded-[14px] border border-white/[0.06] bg-[#141418] px-4 py-3 text-left text-[14px]"
              >
                <span className="min-w-0 truncate text-white/90">
                  {o.customer || 'Cliente'} ·{' '}
                  {o.items.reduce((t, i) => t + i.qty, 0)} prod.
                </span>
                <span
                  className={`shrink-0 font-bold ${
                    o.status === 'DELIVERED' ? 'text-[#34D399]' : 'text-[#F87171]'
                  }`}
                >
                  {o.status === 'DELIVERED' ? fmtBs(o.subtotal) : 'Cancelado'}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Detalle del pedido en sheet iOS */}
      <IosSheet
        open={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Pedido ${shortOrderCode(selectedOrder.id)}` : ''}
      >
        {selectedOrder && (
          <div className="space-y-4 pb-2">
            <div className="flex items-center justify-between text-[14px] text-[#9A9AA2]">
              <span>Cliente: {selectedOrder.customer || 'Cliente'}</span>
              <span className="font-bold text-[#F2CE72]">{fmtBs(selectedOrder.subtotal)}</span>
            </div>
            <ul className="space-y-2.5 rounded-[18px] border border-white/10 bg-[#101014] p-4">
              {selectedOrder.items.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="text-[15.5px] text-white">
                  <span className="font-bold text-[#F2CE72]">{item.qty}×</span> {item.name}
                  {item.optionsLabel && (
                    <p className="pl-6 text-[13px] text-[#9A9AA2]">{item.optionsLabel}</p>
                  )}
                  {item.notes && (
                    <p className="pl-6 text-[13px] text-[#F2CE72]">“{item.notes}”</p>
                  )}
                </li>
              ))}
            </ul>
            {selectedOrder.note && (
              <p className="rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-[14px] text-white/90">
                Nota: “{selectedOrder.note}”
              </p>
            )}
            <p className="text-[13.5px] text-[#9A9AA2]">
              {selectedOrder.status === 'PICKED_UP' || selectedOrder.status === 'DELIVERED'
                ? `${selectedOrder.driverName || 'El repartidor'} ya recogió el pedido. Se marcó automáticamente.`
                : selectedOrder.status === 'ACCEPTED'
                ? `${selectedOrder.driverName || 'El repartidor'} viene a recogerlo.`
                : 'Estamos asignando un repartidor. Alístalo mientras llega.'}
            </p>
            <IosButton variant="ghost" onClick={() => setSelectedOrder(null)}>
              Cerrar
            </IosButton>
          </div>
        )}
      </IosSheet>
    </div>
  );
}
