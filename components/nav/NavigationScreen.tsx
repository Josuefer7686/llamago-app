'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Flag, LocateFixed, Map as MapIcon,
  Undo2, Volume2, VolumeX, X, Loader2, AlertTriangle,
} from 'lucide-react';
import { useNav, type NavTarget } from '@/lib/nav/store';
import { bearing, distM, locateOnRoute, remainingSeconds, routeOnRoads, stepText, type NavRoute, type NavStep } from '@/lib/nav/router';
import { useAppStore } from '@/store/useAppStore';
import { haptics } from '@/utils/haptics';

const NavMap = dynamic(() => import('./NavMap'), { ssr: false, loading: () => <div className="h-full w-full bg-surface" /> });

type Pos = { lat: number; lng: number; acc: number; heading: number | null; speed: number | null };

const KIND_LABEL: Record<string, string> = {
  pickup: 'Al pasajero', destination: 'Al destino', hunt: 'A la zona de caza', restaurant: 'Al restaurante', customer: 'Al cliente', place: 'Destino',
};

export function fmtMeters(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

function StepIcon({ s, className }: { s: NavStep; className?: string }) {
  if (s.type === 'arrive') return <Flag className={className} aria-hidden />;
  switch (s.modifier) {
    case 'right': case 'sharp right': return <CornerUpRight className={className} aria-hidden />;
    case 'left': case 'sharp left': return <CornerUpLeft className={className} aria-hidden />;
    case 'slight right': return <ArrowUpRight className={className} aria-hidden />;
    case 'slight left': return <ArrowUpLeft className={className} aria-hidden />;
    case 'uturn': return <Undo2 className={className} aria-hidden />;
    default: return <ArrowUp className={className} aria-hidden />;
  }
}

const VOICE_KEY = 'llamago_nav_voice';
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

function speak(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-ES';
    const v = window.speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('es'));
    if (v) u.voice = v;
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  } catch { /* sin voz */ }
}

/**
 * Pantalla de navegación paso a paso con NUESTRO mapa.
 * Ruta más rápida (lib/nav/router), sigue al conductor, avisa los giros con voz,
 * recalcula si se desvía y mantiene la pantalla encendida.
 */
export function NavigationScreen() {
  const target = useNav((s) => s.target);
  const stop = useNav((s) => s.stop);
  // El objetivo se pasa como prop: al salir el store queda en null y la pantalla que se despide (animación) aún se dibuja
  return <AnimatePresence>{target && <NavInner key={`${target.lat},${target.lng}`} target={target} onClose={stop} />}</AnimatePresence>;
}

function NavInner({ target, onClose }: { target: NavTarget; onClose: () => void }) {
  const reduce = useReducedMotion();
  const storeLoc = useAppStore((s) => s.currentLocation);
  const [pos, setPos] = useState<Pos | null>(storeLoc ? { lat: storeLoc.lat, lng: storeLoc.lng, acc: 50, heading: null, speed: null } : null);
  const [gpsError, setGpsError] = useState(false);
  const [route, setRoute] = useState<NavRoute | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'noroute' | 'rerouting'>('loading');
  const [follow, setFollow] = useState(true);
  const [overviewKey, setOverviewKey] = useState(0);
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem(VOICE_KEY) !== '0'; } catch { return true; } });
  const [loc, setLoc] = useState<{ along: number; off: number; idx: number } | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const hintRef = useRef(0);
  const offCount = useRef(0);
  const lastReroute = useRef(0);
  const requested = useRef(false);
  const spoken = useRef(new Set<string>());
  const lastFix = useRef<Pos | null>(null);
  const routeRef = useRef<NavRoute | null>(null);
  const statusRef = useRef(status);
  const voiceRef = useRef(voice);
  useEffect(() => { statusRef.current = status; voiceRef.current = voice; }, [status, voice]);

  const calc = useCallback(async (from: { lat: number; lng: number }, reroute: boolean) => {
    requested.current = true;
    setStatus(reroute ? 'rerouting' : 'loading');
    statusRef.current = reroute ? 'rerouting' : 'loading';
    lastReroute.current = Date.now();
    const r = await routeOnRoads(from, target);
    hintRef.current = 0;
    offCount.current = 0;
    routeRef.current = r;
    setRoute(r);
    if (r) {
      const l = locateOnRoute(r, from, 0);
      hintRef.current = l.idx;
      setLoc(l);
      setStatus('ok');
      statusRef.current = 'ok';
      spoken.current = new Set();
      if (voiceRef.current) speak(reroute ? 'Ruta recalculada' : `${stepText(r.steps[0])}. Llegas en ${Math.max(1, Math.round(r.durationS / 60))} minutos`);
    } else {
      setStatus('noroute');
      statusRef.current = 'noroute';
    }
  }, [target]);
  const calcRef = useRef(calc);
  useEffect(() => { calcRef.current = calc; }, [calc]);

  // GPS propio de alta precisión mientras se navega; cada lectura ubica al conductor sobre la ruta
  useEffect(() => {
    if (!('geolocation' in navigator)) { const t = setTimeout(() => setGpsError(true), 0); return () => clearTimeout(t); }
    const onFix = (np: Pos) => {
      const prev = lastFix.current;
      if (np.heading != null && !Number.isNaN(np.heading) && (np.speed ?? 0) > 1) setHeading(np.heading);
      else if (prev && distM(prev.lat, prev.lng, np.lat, np.lng) > 6) setHeading(bearing(prev.lat, prev.lng, np.lat, np.lng));
      if (!prev || distM(prev.lat, prev.lng, np.lat, np.lng) > 6) lastFix.current = np;
      setPos(np);
      setNow(Date.now());
      if (!requested.current) { void calcRef.current(np, false); return; }
      const r = routeRef.current;
      if (!r) return;
      const l = locateOnRoute(r, np, hintRef.current);
      hintRef.current = l.idx;
      setLoc(l);
      // ¿se salió de la ruta? (con GPS decente, dos lecturas seguidas)
      if (l.off > 45 && np.acc <= 60) offCount.current++;
      else offCount.current = 0;
      if ((offCount.current >= 2 || l.off > 200) && Date.now() - lastReroute.current > 6000 && statusRef.current === 'ok') {
        haptics.impact();
        void calcRef.current(np, true);
      }
    };
    const id = navigator.geolocation.watchPosition(
      (p) => { setGpsError(false); onFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed }); },
      () => setGpsError(true),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    );
    // si el GPS tarda, arrancar con la última ubicación conocida
    const t = setTimeout(() => {
      const s = useAppStore.getState().currentLocation;
      if (!requested.current && s) void calcRef.current(s, false);
    }, 3500);
    return () => { navigator.geolocation.clearWatch(id); clearTimeout(t); };
  }, []);

  // pantalla siempre encendida mientras navega
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    void get();
    const onVis = () => { if (document.visibilityState === 'visible') void get(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => {}); };
  }, []);

  const remainingM = route && loc ? Math.max(0, route.distanceM - loc.along) : route?.distanceM ?? 0;
  const remainingS = route && loc ? remainingSeconds(route, loc.along, loc.idx) : route?.durationS ?? 0;
  const directM = pos ? distM(pos.lat, pos.lng, target.lat, target.lng) : Infinity;
  const arrived = (route != null && remainingM < 25) || directM < 30;

  const { next, after, toNext } = useMemo(() => {
    if (!route) return { next: null as NavStep | null, after: null as NavStep | null, toNext: 0, nextIdx: -1 };
    const along = loc?.along ?? 0;
    const i = route.steps.findIndex((s, k) => k > 0 && route.cum[s.at] > along + 3);
    const n = i >= 0 ? route.steps[i] : route.steps[route.steps.length - 1];
    const a = i >= 0 && i + 1 < route.steps.length ? route.steps[i + 1] : null;
    return { next: n, after: a, toNext: Math.max(0, route.cum[n.at] - along), nextIdx: i };
  }, [route, loc]);

  // voz: aviso lejos (~200 m) y cerca (~35 m) de cada giro
  useEffect(() => {
    if (!voice || !next || !route || status !== 'ok') return;
    const key = `${next.at}`;
    if (next.type === 'arrive') {
      if (arrived && !spoken.current.has('arr')) { spoken.current.add('arr'); speak(stepText(next, target.name)); haptics.success(); }
      return;
    }
    if (toNext <= 40 && !spoken.current.has(key + 'n')) {
      spoken.current.add(key + 'n'); spoken.current.add(key + 'f');
      speak(stepText(next)); haptics.impact();
    } else if (toNext <= 220 && toNext > 80 && !spoken.current.has(key + 'f')) {
      spoken.current.add(key + 'f');
      speak(`En ${fmtMeters(toNext).replace('m', 'metros').replace('km', 'kilómetros')}, ${lowerFirst(stepText(next))}`);
    }
  }, [toNext, next, voice, route, status, arrived, target.name]);

  const toggleVoice = () => {
    setVoice((v) => { try { localStorage.setItem(VOICE_KEY, v ? '0' : '1'); } catch { /* */ } if (v) window.speechSynthesis?.cancel(); return !v; });
    haptics.selection();
  };

  const eta = new Date(now + remainingS * 1000);
  const etaTxt = `${String(eta.getHours()).padStart(2, '0')}:${String(eta.getMinutes()).padStart(2, '0')}`;
  const mins = Math.max(1, Math.round(remainingS / 60));
  const farFromStreet = route && route.snapM[1] > 60;

  return (
    <motion.div
      role="dialog" aria-modal="true" aria-label={`Navegación: ${target.name}`}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className="fixed inset-0 z-[3000] bg-background"
    >
      <div className="absolute inset-0 isolate z-0">
        <NavMap
          pos={pos} heading={heading} route={route} along={loc?.along ?? 0} alongIdx={loc?.idx ?? 0}
          target={target} follow={follow} overviewKey={overviewKey}
          onUserMove={() => setFollow(false)}
        />
      </div>

      {/* Instrucción grande arriba */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="pointer-events-auto rounded-3xl border border-white/10 bg-[#0d1a12]/95 p-3.5 shadow-2xl backdrop-blur-xl">
          {status === 'loading' ? (
            <p className="flex items-center gap-2.5 py-2 text-[15px] font-bold"><Loader2 className="h-5 w-5 animate-spin text-gold-primary" aria-hidden /> {pos ? 'Calculando la ruta más rápida…' : 'Buscando tu ubicación…'}</p>
          ) : status === 'noroute' ? (
            <div className="flex items-start gap-2.5 py-1">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden />
              <div>
                <p className="text-[15px] font-bold">No encontramos calles cerca</p>
                <p className="text-xs text-text-secondary">Ve guiándote con el pin verde ({fmtMeters(directM)} en línea recta).</p>
                {pos && <button type="button" onClick={() => void calc(pos, false)} className="mt-2 min-h-9 rounded-xl bg-white/10 px-3 text-sm font-bold touch-manipulation">Reintentar</button>}
              </div>
            </div>
          ) : arrived ? (
            <div className="flex items-center gap-3 py-1">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-background"><Flag className="h-8 w-8" aria-hidden /></span>
              <div className="min-w-0">
                <p className="font-display text-2xl font-black">¡Llegaste!</p>
                <p className="truncate text-sm text-text-secondary">{target.name}</p>
              </div>
            </div>
          ) : next ? (
            <>
              <div className="flex items-center gap-3">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-background">
                  <StepIcon s={next} className="h-10 w-10" />
                </span>
                <div className="min-w-0 flex-1">
                  <motion.p key={next.at} initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="font-display text-[30px] font-black leading-none tabular-nums">
                    {fmtMeters(toNext)}
                  </motion.p>
                  <p className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug">{next.type === 'arrive' ? `Llegas a ${target.name}` : stepText(next)}</p>
                </div>
              </div>
              {after && after.type !== 'arrive' && route && route.cum[after.at] - route.cum[next.at] < 120 && (
                <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-black/30 px-2.5 py-1.5 text-xs font-semibold text-white/80">
                  Luego <StepIcon s={after} className="h-4 w-4" /> {stepText(after)}
                </p>
              )}
              {status === 'rerouting' && <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-amber-300"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Te saliste de la ruta, recalculando…</p>}
            </>
          ) : null}
          {gpsError && <p className="mt-2 rounded-xl bg-red-500/15 px-2.5 py-1.5 text-xs font-semibold text-red-200">Sin señal de GPS. Activa la ubicación del teléfono.</p>}
        </div>
      </div>

      {/* botones del mapa */}
      <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2">
        <button type="button" onClick={toggleVoice} aria-label={voice ? 'Silenciar voz' : 'Activar voz'} className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-surface/95 shadow-lg touch-manipulation active:scale-95">
          {voice ? <Volume2 className="h-5 w-5" aria-hidden /> : <VolumeX className="h-5 w-5 text-text-secondary" aria-hidden />}
        </button>
        {route && (
          <button type="button" onClick={() => { setFollow(false); setOverviewKey((k) => k + 1); haptics.selection(); }} aria-label="Ver toda la ruta" className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-surface/95 shadow-lg touch-manipulation active:scale-95">
            <MapIcon className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>
      <AnimatePresence>
        {!follow && pos && (
          <motion.button
            type="button" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
            onClick={() => { setFollow(true); haptics.selection(); }}
            className="absolute z-10 bottom-[calc(132px+env(safe-area-inset-bottom))] left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-white px-4 text-sm font-black text-background shadow-xl touch-manipulation active:scale-95"
          >
            <LocateFixed className="h-4 w-4" aria-hidden /> Seguir mi ubicación
          </motion.button>
        )}
      </AnimatePresence>

      {/* barra de abajo: tiempo, distancia, salir */}
      <div className="absolute inset-x-0 bottom-0 z-10 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-surface/95 p-3.5 shadow-2xl backdrop-blur-xl">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-gold-primary">{KIND_LABEL[target.kind ?? 'place']}</p>
            <p className="truncate text-sm font-bold">{target.name}</p>
            {route && !arrived ? (
              <p className="mt-0.5 text-sm tabular-nums text-text-secondary">
                <span className="font-display text-xl font-black text-emerald-400">{mins} min</span> · {fmtMeters(remainingM)} · llegas {etaTxt}
              </p>
            ) : null}
            {farFromStreet && !arrived && <p className="text-[11px] text-amber-300">El punto está a {fmtMeters(route!.snapM[1])} de la calle más cercana.</p>}
          </div>
          <button
            type="button" onClick={() => { window.speechSynthesis?.cancel(); haptics.selection(); onClose(); }}
            className={`flex min-h-12 shrink-0 items-center gap-1.5 rounded-2xl px-4 font-black touch-manipulation active:scale-95 ${arrived ? 'bg-emerald-500 text-background' : 'bg-red-500/90 text-white'}`}
          >
            {arrived ? 'Listo' : <><X className="h-4 w-4" aria-hidden /> Salir</>}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
