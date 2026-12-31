'use client';

import { useEffect, useState } from 'react';
import { useAppStore, type UserProfile } from '@/store/useAppStore';
import { useDevErrandStore } from '@/store/useDevErrandStore';
import { FlaskConical, Bike, User, X, Bug, RotateCw, Trash2, Camera, Check, Loader2, ShoppingBag, FastForward } from 'lucide-react';

const TESTER_DRIVER: UserProfile = {
  id: 'dev-tester-driver',
  name: 'Conductor Tester',
  email: 'conductor.tester@llamago.bo',
  phone: '+59170000001',
  role: 'DRIVER',
  hasSelectedRole: true,
  rating: 4.9,
  ratingsCount: 12,
  trips: 12,
  walletBalance: 50,
  freeTripsRemaining: 0,
  vehicleType: 'MOTOTAXI',
  motorcycle: 'Honda Wave 110',
  plate: 'TEST-2027',
  verified: true,
  hasCompletedDriverTutorial: true,
};

const TESTER_BIKE_DRIVER: UserProfile = {
  id: 'dev-tester-driver',
  name: 'Repartidor Bici Tester',
  email: 'bici.tester@llamago.bo',
  phone: '+59170000003',
  role: 'DRIVER',
  hasSelectedRole: true,
  rating: 5.0,
  ratingsCount: 8,
  trips: 8,
  walletBalance: 35,
  freeTripsRemaining: 0,
  vehicleType: 'BICI',
  motorcycle: 'Bicicleta Montañera Aro 26',
  plate: 'BICI',
  verified: true,
  hasCompletedDriverTutorial: true,
};

const TESTER_PASSENGER: UserProfile = {
  id: 'dev-tester-passenger',
  name: 'Pasajero Tester',
  email: 'pasajero.tester@llamago.bo',
  phone: '+59170000002',
  role: 'PASSENGER',
  hasSelectedRole: true,
  rating: 5.0,
  ratingsCount: 5,
  trips: 5,
};

interface DevLogEntry {
  id: number;
  time: string;
  level: 'error' | 'warn';
  text: string;
}

/**
 * Selector rápido de cuentas Tester + Debugger + Capturas directas al servidor SOLO en desarrollo local.
 * Next.js elimina este componente por completo en compilaciones de producción.
 */
export function DevTesterSwitcher() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'roles' | 'logs' | 'capture'>('roles');
  const [logs, setLogs] = useState<DevLogEntry[]>([]);
  const [note, setNote] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [hideForShot, setHideForShot] = useState(false);
  const [captureStatus, setCaptureStatus] = useState<string | null>(null);
  const { user, activeTab, currentView, loginUser, setCurrentView, setActiveTab, setDriverState, setActiveTransportMode } = useAppStore();
  const devErrand = useDevErrandStore((s) => s.errand);
  const advanceWaitMinutes = useDevErrandStore((s) => s.advanceWaitMinutes);
  const cancelDevErrand = useDevErrandStore((s) => s.cancelDevErrand);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;

    let seq = 1;
    const pushLog = (level: 'error' | 'warn', text: string) => {
      const time = new Date().toLocaleTimeString('es-BO', { hour12: false });
      setLogs((prev) => [{ id: seq++, time, level, text: text.slice(0, 260) }, ...prev].slice(0, 30));
    };

    const onError = (ev: ErrorEvent) => {
      pushLog('error', ev.message || String(ev.error || 'Error JS'));
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      pushLog('error', `Promise: ${String(ev.reason?.message || ev.reason || 'rechazada')}`);
    };

    const origErr = console.error;
    console.error = (...args: unknown[]) => {
      pushLog('error', args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      origErr.apply(console, args);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      console.error = origErr;
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  const switchTo = (profile: UserProfile) => {
    loginUser(profile, 'MAIN_APP');
    setActiveTab('HOME');
    setCurrentView('MAIN_APP');
    if (profile.role === 'DRIVER' && devErrand && devErrand.status !== 'DELIVERED') {
      setDriverState('ONLINE');
    } else if (profile.role === 'PASSENGER' && devErrand && devErrand.status !== 'DELIVERED') {
      setActiveTransportMode('TERMINAL_INTERPROVINCIAL');
    }
    setOpen(false);
  };

  const sendCapture = async (customNote?: string) => {
    if (capturing) return;
    setCapturing(true);
    setCaptureStatus(null);
    setHideForShot(true);

    // Esperar 2 frames para que desaparezca la barra Dev antes de sacar la foto
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    const meta = {
      url: window.location.href,
      pathname: window.location.pathname,
      role: user?.role ?? 'ANON',
      userId: user?.id ?? null,
      activeTab,
      currentView,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      dpr: window.devicePixelRatio || 1,
      userAgent: navigator.userAgent,
    };

    const isAndroidApp =
      /Android/i.test(navigator.userAgent) &&
      (/LlamaGOApp|; wv\)/i.test(navigator.userAgent) ||
        Boolean((window as unknown as { Capacitor?: unknown }).Capacitor));

    try {
      let data: { ok?: boolean; needsDomFallback?: boolean; source?: string; error?: string } | null = null;

      if (isAndroidApp) {
        const res = await fetch('/api/dev/capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preferAdb: true,
            note: customNote ?? note,
            meta,
            logs,
          }),
        });
        data = await res.json();
      }

      if (!data?.ok) {
        const { domToPng } = await import('modern-screenshot');
        const imageDataUrl = await domToPng(document.documentElement, {
          scale: Math.min(window.devicePixelRatio || 1, 2),
          backgroundColor: '#070807',
          width: window.innerWidth,
          height: window.innerHeight,
          filter: (node) =>
            !(node instanceof HTMLElement && node.dataset?.devOverlay === 'true'),
        });

        const res = await fetch('/api/dev/capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl,
            note: customNote ?? note,
            meta,
            logs,
          }),
        });
        data = await res.json();
      }

      if (data?.ok) {
        setNote('');
        setCaptureStatus(data.source === 'adb' ? 'Enviada (HD USB)' : 'Enviada (Wi-Fi)');
        setTimeout(() => setCaptureStatus(null), 3000);
      } else {
        setCaptureStatus(data?.error || 'Error al enviar');
        setTimeout(() => setCaptureStatus(null), 3500);
      }
    } catch (err) {
      setCaptureStatus(err instanceof Error ? err.message.slice(0, 40) : 'Error de red');
      setTimeout(() => setCaptureStatus(null), 3500);
    } finally {
      setHideForShot(false);
      setCapturing(false);
    }
  };

  if (hideForShot) {
    return null;
  }

  return (
    <div data-dev-overlay="true" className="fixed bottom-24 left-3 z-[200]">
      {open ? (
        <div className="w-72 rounded-2xl border border-gold-primary/50 bg-[#0E0F0D]/95 p-3 text-white shadow-2xl backdrop-blur-xl">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-gold-primary">
              <FlaskConical className="h-3.5 w-3.5" />
              LlamaGO Dev
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full p-1 text-white/60 hover:text-gold-primary"
                title="Recargar en vivo"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-white/60 hover:text-white"
                aria-label="Cerrar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-xl bg-white/[0.05] p-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setTab('roles')}
              className={`rounded-lg py-1 ${tab === 'roles' ? 'bg-gold-primary text-[#070807]' : 'text-white/65'}`}
            >
              Cuentas
            </button>
            <button
              type="button"
              onClick={() => setTab('capture')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1 ${tab === 'capture' ? 'bg-gold-primary text-[#070807]' : 'text-white/65'}`}
            >
              <Camera className="h-3 w-3" />
              <span>Foto</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1 ${tab === 'logs' ? 'bg-gold-primary text-[#070807]' : 'text-white/65'}`}
            >
              <Bug className="h-3 w-3" />
              <span>Logs ({logs.length})</span>
            </button>
          </div>

          {tab === 'roles' ? (
            <div className="space-y-1.5">
              {devErrand && (
                <div className="mb-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-2 text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between gap-1 text-emerald-200 font-bold">
                    <span className="inline-flex items-center gap-1 truncate">
                      <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      Mandado en prueba
                    </span>
                    <button
                      type="button"
                      onClick={() => cancelDevErrand()}
                      className="text-[10px] text-rose-300 hover:underline shrink-0"
                    >
                      Reiniciar
                    </button>
                  </div>
                  <p className="text-[10px] text-white/65 truncate">
                    Estado: {devErrand.status} · Cambia de rol abajo
                  </p>
                  {devErrand.status === 'AT_PLACE' && (
                    <button
                      type="button"
                      onClick={() => advanceWaitMinutes(3)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 border border-amber-400/40 px-2 py-1 text-[10px] font-black text-amber-200 active:scale-95"
                    >
                      <FastForward className="h-3 w-3" /> +3 min espera ({devErrand.waitMinutes}m)
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => switchTo(TESTER_DRIVER)}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-95 ${
                  user?.id === TESTER_DRIVER.id && user?.vehicleType !== 'BICI'
                    ? 'border-gold-primary bg-gold-primary/20 text-gold-primary'
                    : 'border-white/10 bg-white/[0.04] text-white'
                }`}
              >
                <Bike className="h-4 w-4 shrink-0 text-gold-primary" />
                <span>Conductor Moto aprobado</span>
              </button>
              <button
                type="button"
                onClick={() => switchTo(TESTER_BIKE_DRIVER)}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-95 ${
                  user?.id === TESTER_BIKE_DRIVER.id && user?.vehicleType === 'BICI'
                    ? 'border-gold-primary bg-gold-primary/20 text-gold-primary'
                    : 'border-white/10 bg-white/[0.04] text-white'
                }`}
              >
                <Bike className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Repartidor en Bici 🚲</span>
              </button>
              <button
                type="button"
                onClick={() => switchTo(TESTER_PASSENGER)}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-95 ${
                  user?.id === TESTER_PASSENGER.id
                    ? 'border-gold-primary bg-gold-primary/20 text-gold-primary'
                    : 'border-white/10 bg-white/[0.04] text-white'
                }`}
              >
                <User className="h-4 w-4 shrink-0 text-gold-primary" />
                <span>Pasajero</span>
              </button>
            </div>
          ) : tab === 'capture' ? (
            <div className="space-y-2">
              <p className="text-[11px] leading-snug text-white/65">
                Manda la pantalla actual + errores directo a tu PC para que yo la lea al instante.
              </p>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nota opcional (ej: botón cortado)"
                className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-2 text-xs text-white placeholder:text-white/40 focus:border-gold-primary focus:outline-none"
              />
              <button
                type="button"
                disabled={capturing}
                onClick={() => void sendCapture()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gold-primary px-3 py-2.5 text-xs font-black text-[#070807] transition active:scale-95 disabled:opacity-60"
              >
                {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                <span>{capturing ? 'Enviando...' : 'Enviar captura al servidor'}</span>
              </button>
              {captureStatus && (
                <p className="text-center text-[11px] font-bold text-emerald-400">{captureStatus}</p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] text-white/55">
                <span>Errores capturados en vivo</span>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLogs([])}
                    className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                  >
                    <Trash2 className="h-3 w-3" /> Limpiar
                  </button>
                )}
              </div>
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 font-mono text-[10px]">
                {logs.length === 0 ? (
                  <p className="py-4 text-center text-white/40">Sin errores hasta ahora ✅</p>
                ) : (
                  logs.map((l) => (
                    <div key={l.id} className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-200">
                      <span className="text-[9px] text-rose-400">[{l.time}]</span> {l.text}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-gold-primary/50 bg-[#0E0F0D]/90 px-3 py-1.5 text-[11px] font-black text-gold-primary shadow-xl backdrop-blur-md transition active:scale-95"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Dev</span>
            {logs.length > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                {logs.length}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={capturing}
            onClick={() => void sendCapture('Captura rápida 1-toque')}
            title="Enviar captura al servidor"
            className="inline-flex items-center gap-1 rounded-full border border-gold-primary/50 bg-[#0E0F0D]/90 px-2.5 py-1.5 text-[11px] font-black text-white shadow-xl backdrop-blur-md transition active:scale-95"
          >
            {capturing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-primary" />
            ) : captureStatus ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-gold-primary" />
            )}
            {captureStatus && <span className="text-[10px] text-emerald-400">{captureStatus}</span>}
          </button>
        </div>
      )}
    </div>
  );
}
