'use client';

import { useEffect, useRef, useState } from 'react';
import { CloudRain, Sparkles, Sun, Wand2 } from 'lucide-react';
import { FORCE_HOURS, RAIN_URL, rainFromWeather, type WeatherMode } from '@/lib/surge';

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' });

/** Lluvia a mano: si el clima se equivoca, el admin dice "llueve" o "ya no llueve" (vale unas horas). */
export function WeatherControl({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [mode, setMode] = useState<WeatherMode | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [christmasMode, setChristmasMode] = useState<boolean>(true);
  const [auto, setAuto] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const unauth = useRef(onUnauthorized);
  useEffect(() => { unauth.current = onUnauthorized; });

  useEffect(() => {
    fetch('/api/admin/weather', { cache: 'no-store' }).then(async (r) => {
      if (r.status === 401) return unauth.current();
      const j = await r.json();
      setMode(j.mode); setUntil(j.untilMs);
      if (typeof j.christmasMode === 'boolean') setChristmasMode(j.christmasMode);
    }).catch(() => setErr('No se pudo leer el modo de lluvia.'));
    fetch(RAIN_URL, { cache: 'no-store' }).then((r) => r.json()).then((j) => setAuto(rainFromWeather(j?.current))).catch(() => setAuto(null));
  }, []);

  const set = async (m: WeatherMode) => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/admin/weather', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: m }) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setMode(j.mode); setUntil(j.untilMs);
      if (typeof j.christmasMode === 'boolean') setChristmasMode(j.christmasMode);
    } catch { setErr('No se pudo guardar. Intenta de nuevo.'); } finally { setBusy(false); }
  };

  const toggleChristmas = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/admin/weather', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ christmasMode: !christmasMode }) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      if (typeof j.christmasMode === 'boolean') setChristmasMode(j.christmasMode);
    } catch { setErr('No se pudo cambiar el Modo Navidad.'); } finally { setBusy(false); }
  };

  const raining = mode === 'rain' || (mode === 'auto' && auto === true);
  const status =
    mode === null ? 'Cargando…'
    : mode === 'rain' ? `Forzado: LLUEVE hasta las ${until ? hhmm(until) : '—'}`
    : mode === 'dry' ? `Forzado: NO llueve hasta las ${until ? hhmm(until) : '—'}`
    : `Automático: el clima dice ${auto === null ? '(sin dato)' : auto ? 'que llueve' : 'que no llueve'}`;

  const btn = (m: WeatherMode, label: string, Icon: typeof Sun, on: boolean) => (
    <button
      type="button" disabled={busy || mode === null} onClick={() => set(m)} aria-pressed={on}
      className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold disabled:opacity-50 ${on ? 'bg-gold-primary text-background' : 'border border-white/10 hover:bg-white/[0.04]'}`}
    >
      <Icon className="h-4 w-4" aria-hidden /> {label}
    </button>
  );

  return (
    <section aria-label="Lluvia" className="mb-8 max-w-3xl rounded-2xl border border-white/10 bg-surface p-4">
      <div className="flex items-center gap-3">
        <CloudRain className={`h-6 w-6 shrink-0 ${raining ? 'text-sky-300' : 'text-text-secondary'}`} aria-hidden />
        <div className="min-w-0">
          <h2 className="font-display text-lg font-extrabold">Lluvia {raining ? '· con recargo' : '· sin recargo'}</h2>
          <p className="text-sm text-text-secondary">{status}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        {btn('rain', 'Está lloviendo', CloudRain, mode === 'rain')}
        {btn('dry', 'Ya no llueve', Sun, mode === 'dry')}
        {btn('auto', 'Automático', Wand2, mode === 'auto')}
      </div>
      <p className="mt-2 text-xs text-text-secondary">Lo forzado dura {FORCE_HOURS} horas y luego vuelve solo a automático. Los teléfonos lo ven en 2 minutos como máximo.</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-display text-sm font-extrabold">
            <Sparkles className="h-4 w-4 text-gold-primary" aria-hidden />
            Modo Navidad en toda la app
          </p>
          <p className="text-xs text-text-secondary">Logo festivo, luces, nieve, Papá Noel y renos en el mapa. Apágalo para volver al diseño original.</p>
        </div>
        <button
          type="button" disabled={busy} onClick={toggleChristmas} aria-pressed={christmasMode}
          className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${christmasMode ? 'bg-emerald-500 text-background' : 'border border-white/15 text-white/80'}`}
        >
          {christmasMode ? 'Activo 🎄' : 'Apagado'}
        </button>
      </div>
      {err && <p role="alert" className="mt-2 text-sm text-red-300">{err}</p>}
    </section>
  );
}
