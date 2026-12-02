'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  ArrowLeft, Bike, Check, CheckCircle2, Copy, Gift, History, QrCode, RefreshCw, ShieldCheck, Sparkles, Star, Trophy, UserPlus, Users, UtensilsCrossed, X,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { levelFor, progressFor, type MissionType, type RewardHistoryItem, type RewardMission } from '@/lib/rewards';
import { refreshRewards, useRewards } from './rewardsStore';

const LEVEL_COLORS = ['#D08A4E', '#C9D1DB', '#FFC61A', '#5EEAD4', '#7DD3FC', '#C4B5FD'];
const levelColor = (i: number) => LEVEL_COLORS[Math.min(i, LEVEL_COLORS.length - 1)];

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', timeZone: 'America/La_Paz' });
const fmtWhen = (ms: number) => {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Ahora';
  if (diff < 3600_000) return `Hace ${Math.floor(diff / 60_000)} min`;
  if (diff < 86400_000) return `Hace ${Math.floor(diff / 3600_000)} h`;
  return fmtDate(ms);
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const MISSION_ICON: Record<MissionType, typeof Bike> = { RIDES: Bike, DELIVERIES: UtensilsCrossed, REFERRALS: UserPlus };
const HISTORY_ICON: Record<RewardHistoryItem['kind'], typeof Bike> = { POINTS: Star, FREE_TRIPS: Gift, LEVEL: Trophy, REFERRAL: UserPlus, INFO: Sparkles };

export function RewardsCenter() {
  const { open, setOpen, data, error } = useRewards();
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const close = () => { haptics.selection(); setOpen(false); setQr(null); };

  // Volver atrás con el botón del teléfono cierra el centro
  useEffect(() => {
    if (!open) return;
    void refreshRewards();
    window.history.pushState({ rewards: true }, '');
    const onPop = () => setOpen(false);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [open, setOpen]);

  const share = () => {
    if (!data) return;
    haptics.impact();
    const text = `¡Hola! 👋 Te invito a LlamaGO, la app de mototaxis, taxis y delivery de Riberalta 🛵. Ves el precio antes de pedir, sin regateo. Regístrate aquí: ${data.link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  const copy = async () => {
    if (!data) return;
    haptics.selection();
    try { await navigator.clipboard.writeText(data.link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* sin portapapeles */ }
  };
  const showQr = async () => {
    if (!data) return;
    haptics.impact();
    try { setQr(await QRCode.toDataURL(data.link, { margin: 1, width: 560, errorCorrectionLevel: 'M', color: { dark: '#05080B', light: '#FFFFFF' } })); } catch { /* ok */ }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="rewards"
          initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
          transition={{ type: 'spring', duration: 0.42, bounce: 0.08 }}
          className="fixed inset-0 z-[2500] flex flex-col bg-background text-white"
          role="dialog" aria-modal="true" aria-label="Centro de recompensas"
        >
          {/* Encabezado */}
          <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.06] bg-background/95 px-4 pb-3 backdrop-blur" style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
            <button onClick={() => window.history.state?.rewards ? window.history.back() : close()} aria-label="Volver" className="grid h-10 w-10 place-items-center rounded-2xl bg-surface-2 active:scale-95">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-black leading-tight tracking-tight">Recompensas</h1>
              <p className="text-[11px] font-semibold text-gold-primary">Tu esfuerzo tiene premio</p>
            </div>
          </header>

          <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-md space-y-5 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4">
              {!data ? (
                error ? (
                  <div className="rounded-3xl border border-white/10 bg-surface p-6 text-center">
                    <p className="text-sm text-text-secondary">{error}</p>
                    <button onClick={() => void refreshRewards()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-2xl bg-gold-primary px-5 text-sm font-black text-background active:scale-95">
                      <RefreshCw className="h-4 w-4" /> Reintentar
                    </button>
                  </div>
                ) : <Skeleton />
              ) : (
                <>
                  <LevelCard points={data.state.points} levels={data.levels} freeTrips={data.freeTripsRemaining} />
                  <InviteCard data={data} onShare={share} onCopy={copy} onQr={showQr} copied={copied} />
                  <Missions missions={data.missions} progress={data.state.missions} />
                  <HowToEarn ride={data.pointsPerRide} delivery={data.pointsPerDelivery} invite={data.referral.points} />
                  <HistoryList items={data.state.history || []} />
                  <p className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-text-secondary">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    Premiamos los viajes bien hechos, nunca la velocidad. Maneja con cuidado: ningún premio vale un accidente.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* QR para que el pasajero lo escanee ahí mismo */}
          <AnimatePresence>
            {qr && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 z-10 grid place-items-center bg-black/80 px-6 backdrop-blur-sm"
                onClick={() => setQr(null)}
              >
                <motion.div
                  initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
                  transition={{ type: 'spring', duration: 0.3, bounce: 0.1 }}
                  className="w-full max-w-xs rounded-[28px] bg-white p-5 text-center text-background"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="mb-2 text-xl font-black tracking-tight">Llama<span className="text-[#E0A800]">GO</span></p>
                  <img src={qr} alt="QR de tu link de invitación" className="mx-auto aspect-square w-full" />
                  <p className="mt-3 text-sm font-black">Escanea con la cámara</p>
                  <p className="mt-1 text-xs text-black/60">Se abre LlamaGO y queda registrado como tu invitado.</p>
                  <button onClick={() => setQr(null)} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-background text-sm font-black text-white active:scale-95">
                    <X className="h-4 w-4" /> Cerrar
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-label="Cargando">
      {[150, 230, 120, 120].map((h, i) => <div key={i} className="animate-pulse rounded-3xl bg-surface" style={{ height: h }} />)}
    </div>
  );
}

function LevelCard({ points, levels, freeTrips }: { points: number; levels: { id: string; name: string; min: number; prize: string }[]; freeTrips: number }) {
  const lv = levelFor(points, levels);
  const color = levelColor(lv.index);
  const pct = lv.next ? Math.min(100, ((points - lv.current.min) / Math.max(1, lv.next.min - lv.current.min)) * 100) : 100;
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-surface p-5">
      <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full blur-3xl" style={{ background: `${color}26` }} />
      <div className="relative flex items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border" style={{ borderColor: `${color}66`, background: `linear-gradient(145deg, ${color}33, ${color}0d)` }}>
          <Trophy className="h-8 w-8" style={{ color }} strokeWidth={2.2} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">Nivel</p>
          <p className="text-2xl font-black leading-tight" style={{ color }}>{lv.current.name}</p>
          <p className="text-sm font-bold tabular-nums text-white/90">{points.toLocaleString('es-BO')} pts</p>
        </div>
        {freeTrips > 0 && (
          <div className="shrink-0 rounded-2xl border border-gold-primary/40 bg-gold-primary/10 px-3 py-2 text-center">
            <p className="text-xl font-black leading-none tabular-nums text-gold-primary">{freeTrips}</p>
            <p className="mt-1 text-[9px] font-bold uppercase leading-tight tracking-wide text-gold-light">viajes<br />gratis</p>
          </div>
        )}
      </div>

      <div className="relative mt-5">
        <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
          <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${color}, ${levelColor(lv.index + 1)})` }}
            initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }} />
        </div>
        <p className="mt-2 text-xs text-text-secondary">
          {lv.next
            ? <>Te faltan <strong className="tabular-nums text-white">{(lv.next.min - points).toLocaleString('es-BO')} pts</strong> para <strong className="text-white">{lv.next.name}</strong>{lv.next.prize ? <> · Premio: <span className="text-gold-light">{lv.next.prize}</span></> : null}</>
            : <>¡Llegaste al nivel más alto! Eres de los mejores de LlamaGO.</>}
        </p>
      </div>

      <ol className="relative mt-4 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${lv.levels.length}, minmax(0, 1fr))` }}>
        {lv.levels.map((l, i) => {
          const reached = i <= lv.index;
          return (
            <li key={l.id} className={`rounded-xl border px-1.5 py-2 text-center ${i === lv.index ? 'border-white/25 bg-white/[0.06]' : 'border-white/[0.06]'}`}>
              <span className="mx-auto mb-1 grid h-5 w-5 place-items-center rounded-full" style={{ background: reached ? levelColor(i) : 'rgba(255,255,255,.08)' }}>
                {reached ? <Check className="h-3 w-3 text-background" strokeWidth={3} /> : null}
              </span>
              <p className="truncate text-[10px] font-bold" style={{ color: reached ? levelColor(i) : 'rgba(255,255,255,.55)' }}>{l.name}</p>
              <p className="text-[10px] tabular-nums text-text-secondary">{l.min.toLocaleString('es-BO')}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function InviteCard({ data, onShare, onCopy, onQr, copied }: { data: NonNullable<ReturnType<typeof useRewards.getState>['data']>; onShare: () => void; onCopy: () => void; onQr: () => void; copied: boolean }) {
  const r = data.state.referrals;
  const n = data.referral.freeTrips;
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-gold-primary/45 bg-gradient-to-b from-gold-primary/[0.14] to-surface p-5 shadow-[0_20px_50px_-24px_rgba(255,198,26,0.45)]">
      <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-gold-primary/15 blur-3xl" />
      <div className="relative">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-gold-primary px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-background">
            <Sparkles className="h-3 w-3" /> Misión principal
          </span>
          {data.referral.open && data.referral.endsAtMs && (
            <span className="text-[11px] font-semibold text-gold-light">Hasta el {fmtDate(data.referral.endsAtMs)}</span>
          )}
        </div>
        <h2 className="mt-3 text-[22px] font-black leading-[1.15] tracking-tight">
          Invita pasajeros y gana <span className="text-gold-primary">{plural(n, 'viaje gratis', 'viajes gratis')}</span> por cada uno
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-white/75">
          Comparte tu link. Cuando un pasajero nuevo se registra con él y hace su <strong className="text-white">primer viaje</strong>, te regalamos {plural(n, 'viaje', 'viajes')} sin comisión{data.referral.points ? ` y ${data.referral.points} pts` : ''}.
        </p>

        {data.referral.open ? (
          <div className="mt-4 space-y-2.5">
            <button onClick={onShare} className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#25D366] text-[15px] font-black text-[#062b14] shadow-lg shadow-[#25D366]/20 transition active:scale-[0.97]">
              <WhatsAppIcon /> Compartir mi link por WhatsApp
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button onClick={onCopy} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-surface-2 text-sm font-bold transition active:scale-[0.97]">
                {copied ? <><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Copiado</> : <><Copy className="h-4 w-4 text-gold-primary" /> Copiar link</>}
              </button>
              <button onClick={onQr} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-surface-2 text-sm font-bold transition active:scale-[0.97]">
                <QrCode className="h-4 w-4 text-gold-primary" /> Mostrar QR
              </button>
            </div>
            <p className="text-center text-[11px] text-text-secondary">Tip: muestra el QR a tu pasajero al terminar el viaje.</p>
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-white/10 bg-background/40 px-4 py-3 text-sm text-text-secondary">
            La promoción de invitados está en pausa. Te avisaremos cuando vuelva.
          </p>
        )}

        <dl className="mt-4 grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-background/40 py-3 text-center">
          {[
            { k: 'Registrados', v: r.registered, icon: Users },
            { k: 'Ya viajaron', v: r.completed, icon: CheckCircle2 },
            { k: 'Viajes ganados', v: r.freeTripsEarned, icon: Gift },
          ].map(({ k, v, icon: Icon }) => (
            <div key={k} className="px-1">
              <dd className="flex items-center justify-center gap-1 text-xl font-black tabular-nums"><Icon className="h-4 w-4 text-gold-primary" />{v}</dd>
              <dt className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-secondary">{k}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Missions({ missions, progress }: { missions: RewardMission[]; progress: Record<string, { periodKey: string; progress: number; doneAtMs?: number }> }) {
  if (!missions.length) return null;
  return (
    <section>
      <h2 className="mb-2.5 px-1 text-sm font-black uppercase tracking-wider text-white/90">Tus misiones</h2>
      <ul className="space-y-2.5">
        {missions.map((m) => {
          const p = progressFor(m, progress?.[m.id]);
          const Icon = MISSION_ICON[m.type];
          const pct = Math.min(100, (p.progress / m.target) * 100);
          return (
            <li key={m.id} className={`rounded-3xl border p-4 ${p.done ? 'border-emerald-500/35 bg-emerald-500/[0.07]' : 'border-white/[0.08] bg-surface'}`}>
              <div className="flex items-start gap-3">
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${p.done ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gold-primary/12 text-gold-primary'}`}>
                  {p.done ? <CheckCircle2 className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold leading-snug">{m.title}</p>
                  {m.description ? <p className="mt-0.5 text-xs leading-snug text-text-secondary">{m.description}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.rewardFreeTrips > 0 && <Chip><Gift className="h-3 w-3" /> {plural(m.rewardFreeTrips, 'viaje gratis', 'viajes gratis')}</Chip>}
                    {m.rewardPoints > 0 && <Chip><Star className="h-3 w-3" /> {m.rewardPoints} pts</Chip>}
                  </div>
                </div>
                <span className="shrink-0 text-sm font-black tabular-nums text-white/90">{p.progress}/{m.target}</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={`h-full rounded-full transition-[width] duration-500 ${p.done ? 'bg-emerald-400' : 'bg-gold-primary'}`} style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-text-secondary">
                {p.done ? '¡Cumplida! El premio ya está en tu cuenta.' : m.period === 'WEEKLY' ? 'Semanal · se reinicia el lunes' : 'Una sola vez'}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const Chip = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-gold-primary/30 bg-gold-primary/10 px-2 py-0.5 text-[11px] font-bold text-gold-light">{children}</span>
);

function HowToEarn({ ride, delivery, invite }: { ride: number; delivery: number; invite: number }) {
  const rows = [
    { icon: Bike, t: 'Cada viaje terminado', v: ride },
    { icon: UtensilsCrossed, t: 'Cada entrega de delivery', v: delivery },
    { icon: UserPlus, t: 'Cada invitado que viaja', v: invite },
  ].filter((r) => r.v > 0);
  if (!rows.length) return null;
  return (
    <section className="rounded-3xl border border-white/[0.08] bg-surface p-4">
      <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-white/90">Cómo sumar puntos</h2>
      <ul className="divide-y divide-white/[0.06]">
        {rows.map(({ icon: Icon, t, v }) => (
          <li key={t} className="flex items-center gap-3 py-2.5 text-sm">
            <Icon className="h-4 w-4 shrink-0 text-gold-primary" />
            <span className="flex-1 text-white/85">{t}</span>
            <span className="font-black tabular-nums text-gold-light">+{v} pts</span>
          </li>
        ))}
        <li className="flex items-center gap-3 py-2.5 text-sm">
          <Trophy className="h-4 w-4 shrink-0 text-gold-primary" />
          <span className="flex-1 text-white/85">Misiones cumplidas</span>
          <span className="font-bold text-text-secondary">Según la misión</span>
        </li>
      </ul>
    </section>
  );
}

function HistoryList({ items }: { items: RewardHistoryItem[] }) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-center gap-1.5 px-1 text-sm font-black uppercase tracking-wider text-white/90"><History className="h-4 w-4" /> Tus premios</h2>
      {items.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-text-secondary">
          Aquí verás cada premio que ganes. ¡Empieza compartiendo tu link!
        </p>
      ) : (
        <ul className="space-y-1.5">
          {items.slice(0, 15).map((h, i) => {
            const Icon = HISTORY_ICON[h.kind] || Sparkles;
            return (
              <li key={`${h.atMs}-${i}`} className="flex items-start gap-3 rounded-2xl bg-surface px-3.5 py-3">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gold-primary" />
                <p className="min-w-0 flex-1 text-[13px] leading-snug text-white/90">{h.text}</p>
                <span className="shrink-0 text-[11px] text-text-secondary">{fmtWhen(h.atMs)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.42 9.42 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.67 2.77a9.37 9.37 0 0 1 2.76 6.68c0 5.2-4.24 9.43-9.45 9.43m8.04-17.47A11.3 11.3 0 0 0 12.04.7C5.8.7.7 5.78.7 12.04c0 2 .52 3.95 1.52 5.67L.6 23.6l6.03-1.58a11.3 11.3 0 0 0 5.41 1.38h.01c6.25 0 11.34-5.09 11.34-11.34 0-3.03-1.18-5.88-3.32-8.02" />
    </svg>
  );
}
