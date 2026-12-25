'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, CheckCircle2, Eye, MousePointerClick, RefreshCw, Sparkles, Star } from 'lucide-react';
import { AD_PLANS } from '@/lib/delivery';
import { IosSpinner } from '@/components/shared/IosSpinner';
import { fmtBs, negociosApi, PortalAuthError, type EarningsReport } from '../types';
import { GOLD_BRIGHT, IOS_SPRING, OfficialLlamaLogo } from '../IosPrimitives';

type RangeKey = 7 | 30 | 90;
const RANGES: { key: RangeKey; label: string }[] = [
  { key: 7, label: '7 días' },
  { key: 30, label: '30 días' },
  { key: 90, label: '90 días' },
];

const shortDate = (k: string) => `${k.slice(6, 8)}/${k.slice(4, 6)}`;

function buildBars(byDay: { day: string; sales: number; orders: number }[], days: RangeKey) {
  if (days === 7) {
    return byDay.map((d) => ({
      label: shortDate(d.day),
      sales: d.sales,
      tooltip: `${shortDate(d.day)}: ${fmtBs(d.sales)}`,
    }));
  }
  const bucketCount = days === 30 ? 6 : 6;
  const size = Math.max(1, Math.ceil(byDay.length / bucketCount));
  const out: { label: string; sales: number; tooltip: string }[] = [];
  for (let i = 0; i < byDay.length; i += size) {
    const chunk = byDay.slice(i, i + size);
    const total = chunk.reduce((s, x) => s + x.sales, 0);
    const first = shortDate(chunk[0].day);
    const last = shortDate(chunk[chunk.length - 1].day);
    out.push({
      label: first,
      sales: total,
      tooltip: `${first}–${last}: ${fmtBs(total)}`,
    });
  }
  return out;
}

export function EarningsScreen({
  onOpenAds,
  onAuthLost,
}: {
  onOpenAds: () => void;
  onAuthLost: () => void;
}) {
  const [range, setRange] = useState<RangeKey>(7);
  const [rep, setRep] = useState<EarningsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial al cambiar el periodo
    setLoading(true);
    setFailed(false);
    setSelectedBar(null);
    negociosApi(`/api/restaurant/report?days=${range}`)
      .then((j) => {
        if (!live) return;
        if (j.ok) setRep(j as EarningsReport);
        else setFailed(true);
        setLoading(false);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof PortalAuthError) onAuthLost();
        else {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [range, tick, onAuthLost]);

  const bars = rep ? buildBars(rep.byDay, range) : [];
  const maxSale = Math.max(1, ...bars.map((b) => b.sales));

  return (
    <div className="px-5 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Top logotipo oficial + refrescar */}
      <div className="mb-4 flex items-center justify-between">
        <OfficialLlamaLogo size={42} rounded="rounded-[12px]" />
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={() => setTick((t) => t + 1)}
          aria-label="Actualizar ganancias"
          className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-[#151519] text-white/85"
        >
          <RefreshCw className={`h-4.5 w-4.5 ${loading ? 'animate-spin text-[#F2CE72]' : ''}`} />
        </motion.button>
      </div>

      <h1 className="text-[31px] font-bold tracking-[-0.03em] text-white">Tus ganancias</h1>

      {/* Segmented Control iOS */}
      <div className="relative mt-4 grid grid-cols-3 rounded-full border border-white/8 bg-[#18181D] p-1">
        {RANGES.map((r) => {
          const active = range === r.key;
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className={`relative z-10 h-10 rounded-full text-[14.5px] font-bold transition-colors ${
                active ? 'text-[#0B0B0D]' : 'text-[#C8C8CE]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="earnings-segment-pill"
                  transition={IOS_SPRING}
                  className="absolute inset-0 -z-10 rounded-full bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] shadow-[0_4px_14px_rgba(229,184,75,0.28)]"
                />
              )}
              {r.label}
            </button>
          );
        })}
      </div>

      {loading && !rep ? (
        <div className="mt-12 flex flex-col items-center gap-3 text-[#8E8E96]">
          <IosSpinner size="md" color={GOLD_BRIGHT} />
          <p className="text-[14px]">Calculando tus ventas…</p>
        </div>
      ) : failed ? (
        <div className="mt-8 rounded-[20px] border border-[#F87171]/30 bg-[#F87171]/10 p-5 text-center">
          <p className="text-[14.5px] text-[#FCA5A5]">No pudimos cargar tu informe.</p>
          <button
            type="button"
            onClick={() => setTick((t) => t + 1)}
            className="mt-3 rounded-full bg-white/10 px-4 py-2 text-[13.5px] font-semibold text-white"
          >
            Reintentar
          </button>
        </div>
      ) : (
        rep && (
          <>
            {/* Tarjeta hero dorada */}
            <motion.section
              key={`${range}-${rep.range.sales}`}
              initial={{ opacity: 0.6, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={IOS_SPRING}
              className="mt-5 rounded-[24px] border border-[#E5B84B]/55 bg-gradient-to-br from-[#3C3116] via-[#1C1A14] to-[#131317] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
            >
              <p className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#F2CE72]">
                <Sparkles className="h-4 w-4" /> Generaste con LlamaGO ({rep.days} días)
              </p>
              <p className="mt-1.5 text-[40px] font-extrabold leading-none tracking-[-0.035em] text-white">
                {fmtBs(rep.range.sales)}
              </p>
              <p className="mt-2 text-[14px] text-[#B8B8C0]">
                {rep.range.orders}{' '}
                {rep.range.orders === 1 ? 'pedido entregado' : 'pedidos entregados'}
                {rep.range.orders > 0 && ` · promedio ${fmtBs(Math.round(rep.range.avg))}`}
              </p>
              <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-white/[0.08] px-3 py-2.5 text-[13px] font-medium text-white/90">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
                <span>LlamaGO no te cobra comisión: el 100 % es tuyo.</span>
              </div>
            </motion.section>

            {/* Plan activo si tiene */}
            {rep.plan && (
              <div className="mt-3.5 rounded-[18px] border border-[#34D399]/35 bg-[#34D399]/10 px-4 py-3 text-[13.5px] text-[#A7F3D0]">
                <span className="font-bold">Plan {AD_PLANS[rep.plan].label} activo</span> · Vigente
                hasta el{' '}
                {new Date(rep.planUntilMs || 0).toLocaleDateString('es-BO', {
                  day: 'numeric',
                  month: 'long',
                })}
                .
              </div>
            )}

            {/* Resumen Hoy vs Histórico */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-[18px] border border-white/10 bg-[#141418] p-4">
                <p className="text-[12.5px] text-[#8E8E96]">Hoy</p>
                <p className="mt-0.5 text-[22px] font-extrabold text-white">
                  {fmtBs(rep.today.sales)}
                </p>
                <p className="text-[12px] text-[#9A9AA2]">{rep.today.orders} pedidos</p>
              </div>
              <div className="rounded-[18px] border border-white/10 bg-[#141418] p-4">
                <p className="text-[12.5px] text-[#8E8E96]">Total histórico</p>
                <p className="mt-0.5 text-[22px] font-extrabold text-[#F2CE72]">
                  {fmtBs(rep.total.sales)}
                </p>
                <p className="text-[12px] text-[#9A9AA2]">{rep.total.orders} pedidos</p>
              </div>
            </div>

            {/* Ventas por día */}
            <section className="mt-4 rounded-[22px] border border-white/10 bg-[#141418] p-4.5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-[16.5px] font-bold tracking-[-0.01em] text-white">
                  Ventas del periodo
                </h2>
                <AnimatePresence mode="wait">
                  {selectedBar !== null && bars[selectedBar] && (
                    <motion.span
                      key={`${range}-${selectedBar}`}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="rounded-full bg-[#E5B84B]/18 px-2.5 py-0.5 text-[11.5px] font-bold text-[#F2CE72]"
                    >
                      {bars[selectedBar].tooltip}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>

              {rep.range.orders === 0 ? (
                <p className="py-6 text-center text-[14px] text-[#8E8E96]">
                  Todavía no hay ventas entregadas en este periodo.
                </p>
              ) : (
                <div className="flex h-[132px] items-end justify-between gap-2 px-1">
                  {bars.map((bar, idx) => {
                    const pct = bar.sales > 0 ? Math.max(12, Math.round((bar.sales / maxSale) * 100)) : 5;
                    const isSel = selectedBar === idx;
                    return (
                      <button
                        key={`${range}-${bar.label}-${idx}`}
                        type="button"
                        onClick={() => setSelectedBar(isSel ? null : idx)}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-2 focus:outline-none"
                        aria-label={bar.tooltip}
                      >
                        <motion.div
                          initial={{ scaleY: 0, opacity: 0.4 }}
                          animate={{
                            scaleY: 1,
                            opacity: bar.sales === 0 ? 0.2 : selectedBar === null || isSel ? 1 : 0.48,
                          }}
                          transition={{ ...IOS_SPRING, delay: idx * 0.04 }}
                          style={{ height: `${pct}%`, transformOrigin: 'bottom' }}
                          className={`w-full max-w-[34px] rounded-[9px] bg-gradient-to-t from-[#C99B34] to-[#F2CE72] transition-opacity ${
                            isSel ? 'shadow-[0_0_20px_rgba(242,206,114,0.45)]' : ''
                          }`}
                        />
                        <span
                          className={`text-[10.5px] font-medium ${
                            isSel ? 'text-[#F2CE72]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {bar.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Lo más vendido */}
            {rep.top.length > 0 && (
              <section className="mt-4 rounded-[22px] border border-white/10 bg-[#141418] p-4.5">
                <h2 className="mb-3.5 flex items-center gap-2 text-[16.5px] font-bold tracking-[-0.01em] text-white">
                  <Star className="h-4.5 w-4.5 fill-[#F2CE72] text-[#F2CE72]" /> Lo más vendido
                </h2>
                <ol className="space-y-3">
                  {rep.top.slice(0, 5).map((item, idx) => (
                    <li key={`${item.name}-${idx}`} className="flex items-center gap-3 text-[15px]">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#E5B84B] text-[13px] font-extrabold text-[#0B0B0D]">
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-white">
                        {item.name}
                      </span>
                      <span className="shrink-0 text-[13px] text-[#9A9AA2]">
                        {item.qty} vend. · {fmtBs(item.sales)}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Estadísticas de anuncios si hubo tráfico */}
            {(rep.ads.views > 0 || rep.ads.clicks > 0) && (
              <section className="mt-4 rounded-[20px] border border-white/10 bg-[#141418] p-4">
                <p className="mb-2.5 text-[14px] font-bold text-white">Resultados de anuncios</p>
                <div className="grid grid-cols-2 gap-3 text-[13.5px]">
                  <p className="flex items-center gap-2 text-white/90">
                    <Eye className="h-4 w-4 text-sky-300" />
                    <span>
                      <b>{rep.ads.views}</b> vistas
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-white/90">
                    <MousePointerClick className="h-4 w-4 text-[#34D399]" />
                    <span>
                      <b>{rep.ads.clicks}</b> entraron
                    </span>
                  </p>
                </div>
              </section>
            )}

            {/* Publicidad opcional */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-[18px] border border-white/10 bg-[#141418] p-3.5 pl-4">
              <p className="text-[13.5px] font-semibold text-white/95">
                ¿Quieres aparecer primero?
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={onOpenAds}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[12px] bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] px-3.5 py-2 text-[12.5px] font-bold text-[#0B0B0D]"
              >
                Ver publicidad opcional <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
            </div>
          </>
        )
      )}
    </div>
  );
}
