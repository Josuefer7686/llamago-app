'use client';

import { useEffect, useRef, useState } from 'react';
import { Navigation, ShoppingBag, Store, CheckCircle2, X, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useAppStore } from '@/store/useAppStore';
import { deliveryApi, deliveryService } from '@/services/deliveryService';
import { errandsApi, errandsService, type ErrandOrderWeb, type OpenErrandWeb } from '@/services/errandsService';
import { bs, fmtKm, roadKm, type DeliveryOrder, type OpenOrder } from '@/lib/delivery';
import { startNav } from '@/lib/nav/store';
import { audio } from '@/utils/audio';
import { haptics } from '@/utils/haptics';

interface Props {
  isOnline: boolean;
  hasActiveTaxi: boolean;
  onJobStateChange?: (hasOverlayCard: boolean) => void;
}

export function DriverHomeJobsCard({ isOnline, hasActiveTaxi, onJobStateChange }: Props) {
  const user = useAppStore((s) => s.user);
  const currentLocation = useAppStore((s) => s.currentLocation);
  const locRef = useRef(currentLocation);
  useEffect(() => { locRef.current = currentLocation; }, [currentLocation]);

  const [openErrands, setOpenErrands] = useState<OpenErrandWeb[]>([]);
  const [activeErrand, setActiveErrand] = useState<ErrandOrderWeb | null>(null);
  const [openDeliveries, setOpenDeliveries] = useState<OpenOrder[]>([]);
  const [activeDelivery, setActiveDelivery] = useState<DeliveryOrder | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const prevIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user?.id || user.role !== 'DRIVER') return;
    const unsubs = [
      errandsService.subscribeOpenErrands((list) => {
        setOpenErrands(list);
      }),
      errandsService.subscribeDriverActiveErrand(user.id, (ord) => {
        setActiveErrand(ord);
      }),
      deliveryService.subscribeOpenOrders((list) => {
        setOpenDeliveries(list);
      }),
      deliveryService.subscribeDriverOrders(user.id, (orders) => {
        const cur = orders.find((o) => o.status === 'ACCEPTED' || o.status === 'PICKED_UP') || null;
        setActiveDelivery(cur);
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user?.id, user?.role]);

  // Alerta sonora cuando entra un nuevo mandado o delivery estando en línea y libre
  useEffect(() => {
    const allIds = [...openErrands.map((e) => `e:${e.id}`), ...openDeliveries.map((d) => `d:${d.id}`)];
    const hasNew = allIds.some((k) => !prevIdsRef.current.has(k));
    prevIdsRef.current = new Set(allIds);
    if (hasNew && isOnline && !hasActiveTaxi && !activeErrand && !activeDelivery) {
      audio.driverIncomingRequest();
      haptics.heavy();
    }
  }, [openErrands, openDeliveries, isOnline, hasActiveTaxi, activeErrand, activeDelivery]);

  // Enviar ubicación en vivo mientras atiende mandado o delivery activo
  useEffect(() => {
    if (!activeErrand && !activeDelivery) return;
    const send = () => {
      const h = locRef.current;
      if (!h) return;
      if (activeErrand && ['GOING_TO_PLACE', 'AT_PLACE', 'DELIVERING'].includes(activeErrand.status)) {
        void errandsApi('update_location', { errandId: activeErrand.id, lat: h.lat, lng: h.lng });
      } else if (activeDelivery) {
        void deliveryApi('location', { orderId: activeDelivery.id, lat: h.lat, lng: h.lng });
      }
    };
    send();
    const id = window.setInterval(send, 10000);
    return () => window.clearInterval(id);
  }, [activeErrand?.id, activeErrand?.status, activeDelivery?.id]);

  const visibleErrands = openErrands.filter((e) => !dismissedIds.includes(`e:${e.id}`));
  const visibleDeliveries = openDeliveries.filter((d) => !dismissedIds.includes(`d:${d.id}`));

  const showingCard =
    !hasActiveTaxi &&
    (Boolean(activeErrand) ||
      Boolean(activeDelivery) ||
      (isOnline && (visibleErrands.length > 0 || visibleDeliveries.length > 0)));

  useEffect(() => {
    onJobStateChange?.(showingCard);
  }, [showingCard, onJobStateChange]);

  if (!showingCard) return null;

  const dismiss = (key: string) => {
    haptics.selection();
    setDismissedIds((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };

  // 1. MANDADO ACTIVO
  if (activeErrand) {
    const err = activeErrand;
    const target =
      err.status === 'DELIVERING'
        ? err.deliveryPlace
        : err.storePlace?.lat && err.storePlace?.lng
          ? { lat: err.storePlace.lat, lng: err.storePlace.lng, name: err.storePlace.name }
          : err.deliveryPlace;

    const runErrand = async (action: string, extra: Record<string, unknown> = {}) => {
      setBusy(true);
      setErrMsg(null);
      const r = await errandsApi(action, { errandId: err.id, ...extra });
      setBusy(false);
      if (!r.ok) {
        haptics.error();
        setErrMsg(r.error || 'No se pudo actualizar.');
      } else {
        haptics.success();
      }
    };

    const statusLabel: Record<string, string> = {
      AWAITING_BASE_QR: '🛍️ ESPERANDO PAGO BASE QR',
      VERIFYING_BASE: `💳 VERIFICAR COMPROBANTE BS ${err.baseFeeBs}`,
      GOING_TO_PLACE: '🛍️ YENDO AL LUGAR',
      AT_PLACE: '🛒 EN EL LUGAR',
      DELIVERING: '🛵 ENTREGANDO MANDADO',
    };

    return (
      <motion.div
        key={`web_act_err_${err.id}`}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="p-4 rounded-3xl bg-surface/95 border-2 border-gold-primary/80 backdrop-blur-xl shadow-2xl space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-gold-primary truncate">
            {statusLabel[err.status] || '🛍️ MANDADO ACTIVO'}
          </span>
          <span className="text-base font-black text-emerald-400 tabular-nums">
            Bs {Number(err.currentTotalBs || err.baseFeeBs || 12).toFixed(2)}
          </span>
        </div>

        <div>
          <p className="text-sm font-extrabold text-white line-clamp-2">{err.description}</p>
          <p className="text-xs text-text-secondary truncate mt-0.5">
            {err.status === 'DELIVERING'
              ? `Entregar a ${err.passengerName} · ${err.deliveryPlace.name}`
              : `${err.storePlace.name} → ${err.deliveryPlace.name}`}
          </p>
        </div>

        {err.status === 'AWAITING_BASE_QR' && (
          <p className="rounded-xl bg-white/[0.06] px-3 py-2 text-[11px] text-text-secondary">
            Tu QR ya se mostró al cliente para pagar Bs {err.baseFeeBs} de base. Apenas suba el comprobante te saldrá aquí.
          </p>
        )}

        {err.status === 'VERIFYING_BASE' && (
          <div className="space-y-2">
            {err.baseReceiptImg && (
              <a href={err.baseReceiptImg} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-white/15 bg-black">
                <img src={err.baseReceiptImg} alt="Comprobante" className="max-h-32 w-full object-contain" />
              </a>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runErrand('verify_base_receipt', { approved: false, reason: 'Comprobante no recibido o monto distinto.' })}
                className="py-2.5 rounded-xl border border-rose-400/50 text-rose-300 text-xs font-black"
              >
                Rechazar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runErrand('verify_base_receipt', { approved: true })}
                className="col-span-2 py-2.5 rounded-xl bg-emerald-400 text-background text-xs font-black"
              >
                Aprobar y empezar
              </button>
            </div>
          </div>
        )}

        {errMsg && (
          <p className="flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errMsg}
          </p>
        )}

        <div className="flex gap-2">
          {target && (
            <button
              type="button"
              onClick={() => startNav({ lat: target.lat, lng: target.lng, name: target.name || 'Destino', kind: 'customer' })}
              className="flex-1 py-2.5 rounded-xl border border-gold-primary/40 text-gold-primary text-xs font-black flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" /> Navegar
            </button>
          )}
          {err.status === 'GOING_TO_PLACE' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runErrand('mark_at_place')}
              className="flex-[2] py-2.5 rounded-xl bg-gold-primary text-background text-xs font-black"
            >
              LLEGUÉ AL LUGAR
            </button>
          )}
          {err.status === 'AT_PLACE' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runErrand('mark_delivering')}
              className="flex-[2] py-2.5 rounded-xl bg-gold-primary text-background text-xs font-black"
            >
              VOY A ENTREGAR
            </button>
          )}
          {err.status === 'DELIVERING' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runErrand('complete')}
              className="flex-[2] py-2.5 rounded-xl bg-emerald-400 text-background text-xs font-black"
            >
              MANDADO ENTREGADO
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  // 2. DELIVERY ACTIVO
  if (activeDelivery) {
    const o = activeDelivery;
    const going = o.status === 'ACCEPTED';
    const target = going ? o.restaurantLoc : { lat: o.address.lat, lng: o.address.lng };

    const runDel = async (action: 'pickup' | 'deliver') => {
      setBusy(true);
      setErrMsg(null);
      const r = await deliveryApi(action, { orderId: o.id });
      setBusy(false);
      if (!r.ok) {
        haptics.error();
        setErrMsg(r.error || 'No se pudo actualizar.');
      } else {
        haptics.success();
      }
    };

    return (
      <motion.div
        key={`web_act_del_${o.id}`}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="p-4 rounded-3xl bg-surface/95 border-2 border-gold-primary/80 backdrop-blur-xl shadow-2xl space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-gold-primary">
            {going ? '🍔 VE AL LOCAL A RECOGER' : '🛵 EN CAMINO AL CLIENTE'}
          </span>
          <span className="text-base font-black text-emerald-400 tabular-nums">+{bs(o.deliveryFee)}</span>
        </div>
        <div>
          <p className="text-sm font-extrabold text-white">{going ? o.restaurantName : o.customerName}</p>
          <p className="text-xs text-text-secondary truncate">{going ? o.restaurantAddress : o.address.text}</p>
        </div>
        {errMsg && (
          <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{errMsg}</p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => startNav({ ...target, name: going ? o.restaurantName : o.customerName, kind: going ? 'restaurant' : 'customer' })}
            className="flex-1 py-2.5 rounded-xl border border-gold-primary/40 text-gold-primary text-xs font-black flex items-center justify-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5" /> Navegar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runDel(going ? 'pickup' : 'deliver')}
            className={`flex-[2] py-2.5 rounded-xl text-xs font-black text-background ${going ? 'bg-gold-primary' : 'bg-emerald-400'}`}
          >
            {going ? 'YA RECOGÍ EL PEDIDO' : 'ENTREGUÉ EL PEDIDO'}
          </button>
        </div>
      </motion.div>
    );
  }

  // 3. NUEVO MANDADO DISPONIBLE
  if (visibleErrands.length > 0) {
    const item = visibleErrands[0];
    const isBike = user?.vehicleType === 'BICI';
    const errandKm =
      currentLocation && item.deliveryPlace
        ? roadKm(currentLocation, { lat: item.deliveryPlace.lat, lng: item.deliveryPlace.lng })
        : null;
    const longErrandForBike = isBike && errandKm != null && errandKm > 3;
    const accept = async () => {
      setBusy(true);
      setErrMsg(null);
      const r = await errandsApi('accept', { errandId: item.id });
      setBusy(false);
      if (!r.ok) {
        haptics.error();
        setErrMsg((r.error || 'No se pudo aceptar.').replace(/^NEED_QR:\s*/, ''));
      } else {
        haptics.success();
      }
    };

    return (
      <motion.div
        key={`web_open_err_${item.id}`}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="p-4 rounded-3xl bg-surface/95 border-2 border-gold-primary backdrop-blur-xl shadow-2xl space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-gold-primary/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-gold-primary">
            <ShoppingBag className="w-3.5 h-3.5" /> Nuevo Mandado · {item.categoryLabel}
          </span>
          <span className="text-lg font-black text-emerald-400 tabular-nums">Base Bs {item.baseFeeBs}</span>
        </div>
        <p className="text-sm font-extrabold text-white line-clamp-2">{item.description}</p>
        <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs space-y-0.5">
          <p className="text-text-secondary truncate">Ir a: {item.storeName}</p>
          <p className="text-gold-light font-semibold truncate">Entregar en: {item.deliveryName} ({item.passengerName})</p>
        </div>
        {longErrandForBike && errandKm != null && (
          <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-snug text-amber-200">
            <strong className="font-extrabold text-amber-300">🚲 Distancia larga ({fmtKm(errandKm)}):</strong> el pago sube según km y tiempo de espera. Tú decides si aceptarlo.
          </p>
        )}
        {errMsg && <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{errMsg}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => dismiss(`e:${item.id}`)}
            className="flex-1 py-3 rounded-xl border border-white/15 text-text-secondary text-xs font-black flex items-center justify-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> OMITIR
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void accept()}
            className="flex-[2] py-3 rounded-xl bg-gold-primary text-background text-xs font-black"
          >
            {busy ? 'ACEPTANDO…' : `ACEPTAR · BS ${item.baseFeeBs}+`}
          </button>
        </div>
      </motion.div>
    );
  }

  // 4. NUEVO DELIVERY DISPONIBLE
  if (visibleDeliveries.length > 0) {
    const job = visibleDeliveries[0];
    const isBike = user?.vehicleType === 'BICI';
    const toRestKm = currentLocation ? roadKm(currentLocation, job.restaurantLoc) : 0;
    const totalDelKm = Math.round((toRestKm + job.distanceKm) * 10) / 10;
    const longDelForBike = isBike && totalDelKm > 3;
    const accept = async () => {
      setBusy(true);
      setErrMsg(null);
      const r = await deliveryApi('accept', { orderId: job.id });
      setBusy(false);
      if (!r.ok) {
        haptics.error();
        setErrMsg(r.error || 'No se pudo aceptar.');
      } else {
        haptics.success();
      }
    };

    return (
      <motion.div
        key={`web_open_del_${job.id}`}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="p-4 rounded-3xl bg-surface/95 border-2 border-gold-primary backdrop-blur-xl shadow-2xl space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-gold-primary/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-gold-primary">
            <Store className="w-3.5 h-3.5" /> Nuevo Delivery
          </span>
          <span className="text-lg font-black text-emerald-400 tabular-nums">Ganas {bs(job.deliveryFee)}</span>
        </div>
        <div>
          <p className="text-sm font-extrabold text-white">{job.restaurantName}</p>
          <p className="text-xs text-text-secondary truncate">{job.addressText} · {fmtKm(job.distanceKm)}</p>
        </div>
        <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs space-y-1">
          <p className="text-white/90 line-clamp-2">{job.itemsSummary}</p>
          <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Pagado por QR · No pagues ni cobres efectivo
          </p>
        </div>
        {longDelForBike && (
          <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-snug text-amber-200">
            <strong className="font-extrabold text-amber-300">🚲 Distancia larga ({fmtKm(totalDelKm)}):</strong> te paga más por el recorrido ({bs(job.deliveryFee)}). Tú decides si aceptarlo.
          </p>
        )}
        {errMsg && <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{errMsg}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => dismiss(`d:${job.id}`)}
            className="flex-1 py-3 rounded-xl border border-white/15 text-text-secondary text-xs font-black flex items-center justify-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> OMITIR
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void accept()}
            className="flex-[2] py-3 rounded-xl bg-gold-primary text-background text-xs font-black"
          >
            {busy ? 'ACEPTANDO…' : `ACEPTAR · ${bs(job.deliveryFee)}`}
          </button>
        </div>
      </motion.div>
    );
  }

  return null;
}
