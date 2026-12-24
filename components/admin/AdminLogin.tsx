'use client';

import { useState } from 'react';
import { CheckCircle2, Crown, Delete, Lock, MessageCircle, ShieldCheck, User } from 'lucide-react';
import { notifyNativeSessionReady, type ClientRole } from '@/lib/adminBridge';

export interface LoginSession {
  role: ClientRole;
  user: 'fernando' | 'eric';
  name: string;
  title: string;
}

interface AdminLoginProps {
  configured: boolean;
  pins: { fernando: boolean; eric: boolean };
  onSuccess: (session: LoginSession) => void;
}

const PROFILES: {
  id: 'fernando' | 'eric';
  name: string;
  badge: string;
  role: ClientRole;
}[] = [
  { id: 'fernando', name: 'Josué Fernando', badge: 'Admin', role: 'ADMIN' },
  { id: 'eric', name: 'Eric', badge: 'Manager y Asesor', role: 'MANAGER' },
];

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Pantalla de ingreso y creación inicial de PIN de 4 dígitos (60 fps matte OLED).
 * - Fiel al diseño de 2 pasos:
 *   1) "¡Bienvenido, <Nombre>!" + píldora del perfil + 4 puntos grandes + teclado
 *   2) "Confirma tu PIN" + "✓ Listo para guardar" cuando coinciden
 */
export function AdminLogin({ configured, pins, onSuccess }: AdminLoginProps) {
  const [selected, setSelected] = useState<'fernando' | 'eric'>('fernando');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isSetup = !pins[selected];
  const activeProfile = PROFILES.find((p) => p.id === selected)!;
  const activeValue = step === 'confirm' ? confirmPin : pin;
  const isConfirmReady = isSetup && step === 'confirm' && confirmPin.length === 4 && confirmPin === pin;

  const resetForm = (nextProfile: 'fernando' | 'eric') => {
    setSelected(nextProfile);
    setPin('');
    setConfirmPin('');
    setStep('enter');
    setError('');
  };

  const submitPin = async (finalPin: string, mode: 'login' | 'setup') => {
    if (busy || finalPin.length !== 4 || !configured) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: selected, pin: finalPin, mode }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok && json.session) {
        notifyNativeSessionReady(json.session.role, json.session.user);
        onSuccess(json.session as LoginSession);
      } else {
        setError(json.error || 'PIN incorrecto.');
        if (mode === 'setup') {
          setPin('');
          setConfirmPin('');
          setStep('enter');
        } else {
          setPin('');
        }
      }
    } catch {
      setError('Sin conexión. Revisa tu internet.');
    } finally {
      setBusy(false);
    }
  };

  const pressDigit = (d: string) => {
    if (busy || !configured) return;
    setError('');
    if (step === 'confirm') {
      if (confirmPin.length >= 4) return;
      setConfirmPin((prev) => prev + d);
      return;
    }
    if (pin.length >= 4) return;
    setPin((prev) => prev + d);
  };

  const pressDelete = () => {
    if (busy) return;
    setError('');
    if (step === 'confirm') setConfirmPin((p) => p.slice(0, -1));
    else setPin((p) => p.slice(0, -1));
  };

  const handleAction = () => {
    if (isSetup) {
      if (step === 'enter') {
        if (pin.length !== 4) return;
        setStep('confirm');
        setConfirmPin('');
        setError('');
        return;
      }
      if (confirmPin.length !== 4) return;
      if (confirmPin !== pin) {
        setError('Los PIN no coinciden. Intenta de nuevo.');
        setPin('');
        setConfirmPin('');
        setStep('enter');
        return;
      }
      void submitPin(pin, 'setup');
    } else {
      void submitPin(pin, 'login');
    }
  };

  return (
    <main className="flex min-h-full flex-col bg-[#05080B] text-[#F9FAFB]">
      {/* Cabecera superior con borde inferior 1px */}
      <header className="flex items-center gap-2.5 border-b border-[#1F2937] px-5 py-3.5">
        <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#FFC61A]">
          <img src="/logo.png" alt="LlamaGO" className="h-6 w-6 object-contain" />
        </div>
        <span className="font-display text-base font-extrabold tracking-tight text-white">Panel</span>
      </header>

      <section className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-between px-5 pb-7 pt-8">
        <div>
          {/* Título y subtítulo */}
          <h1 className="text-center font-display text-2xl font-extrabold text-white">
            {isSetup
              ? step === 'confirm'
                ? 'Confirma tu PIN'
                : `¡Bienvenido, ${activeProfile.name.split(' ')[0]}!`
              : '¿Quién está entrando?'}
          </h1>
          <p className="mx-auto mt-1.5 max-w-[240px] text-center text-xs leading-relaxed text-[#9CA3AF]">
            {isSetup
              ? step === 'confirm'
                ? 'Vuelve a escribir tus 4 números para guardarlo.'
                : 'Vamos a crear tu PIN de 4 dígitos para entrar.'
              : 'Elige tu perfil e ingresa tu PIN de 4 dígitos.'}
          </p>

          {/* Modo creación Paso 1: píldora compacta del perfil activo (tocar cambia de usuario) */}
          {isSetup && step === 'enter' && (
            <button
              type="button"
              onClick={() => resetForm(selected === 'fernando' ? 'eric' : 'fernando')}
              className="mt-6 flex w-full items-center justify-between gap-2 rounded-xl border border-[#1F2937] bg-[#0E141B] px-3.5 py-2.5 text-left active:bg-[#161E27]"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#161E27] text-[#F9FAFB]">
                  <User className="h-4 w-4" aria-hidden />
                </span>
                <span className="truncate text-sm font-bold text-white">{activeProfile.name}</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  selected === 'fernando'
                    ? 'bg-[#FFC61A] text-[#05080B]'
                    : 'bg-[#22C55E] text-[#05080B]'
                }`}
              >
                {activeProfile.badge}
              </span>
            </button>
          )}

          {/* Modo login normal: 2 tarjetas de perfil */}
          {!isSetup && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              {PROFILES.map((p) => {
                const active = selected === p.id;
                const isAdmin = p.id === 'fernando';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => resetForm(p.id)}
                    aria-pressed={active}
                    className={`relative flex flex-col items-center rounded-2xl border px-3 py-3.5 ${
                      active
                        ? isAdmin
                          ? 'border-[#FFC61A] bg-[#0E141B]'
                          : 'border-[#22C55E] bg-[#0E141B]'
                        : 'border-[#1F2937] bg-[#0B1116] opacity-75'
                    }`}
                  >
                    <span className="absolute right-2.5 top-2.5 text-[#9CA3AF]">
                      {isAdmin ? (
                        <Crown className={`h-3.5 w-3.5 ${active ? 'text-[#FFC61A]' : ''}`} aria-hidden />
                      ) : (
                        <MessageCircle className={`h-3.5 w-3.5 ${active ? 'text-[#22C55E]' : ''}`} aria-hidden />
                      )}
                    </span>
                    <div
                      className={`grid h-11 w-11 place-items-center rounded-full border ${
                        isAdmin
                          ? 'border-[#FFC61A]/60 bg-[#161E27] text-[#FFC61A]'
                          : 'border-[#22C55E]/50 bg-[#161E27] text-[#22C55E]'
                      }`}
                    >
                      <User className="h-5 w-5" aria-hidden />
                    </div>
                    <span className="mt-2 text-xs font-bold text-white">{p.name}</span>
                    <span
                      className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isAdmin ? 'bg-[#FFC61A]/15 text-[#FFC61A]' : 'bg-[#22C55E]/15 text-[#22C55E]'
                      }`}
                    >
                      {isAdmin && <ShieldCheck className="h-2.5 w-2.5" aria-hidden />}
                      {p.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Caja de 4 puntos grandes */}
          <div className="mt-4 rounded-2xl border border-[#1F2937] bg-[#0E141B] px-4 py-5">
            <div className="relative flex items-center justify-center gap-4">
              {[0, 1, 2, 3].map((i) => {
                const filled = i < activeValue.length;
                return (
                  <span
                    key={i}
                    className={`h-5 w-5 rounded-full border ${
                      filled
                        ? 'border-[#FFC61A] bg-[#FFC61A]'
                        : 'border-[#374151] bg-[#05080B]'
                    }`}
                  />
                );
              })}
              {isSetup && step === 'enter' && (
                <Lock className="absolute right-0 h-4 w-4 text-[#FFC61A]" aria-hidden />
              )}
            </div>

            {isConfirmReady && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#22C55E]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                Listo para guardar
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-2.5 text-center text-xs font-semibold text-[#F43F5E]">
              {error}
            </p>
          )}
          {!configured && (
            <p className="mt-3 rounded-xl border border-[#FFC61A]/40 bg-[#0E141B] p-3 text-center text-xs text-[#FFC61A]">
              Falta configurar <code className="font-mono">ADMIN_SESSION_SECRET</code> en el servidor.
            </p>
          )}
        </div>

        {/* Teclado numérico + botón principal */}
        <div className="mt-6">
          <div className="grid grid-cols-3 gap-2.5">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pressDigit(k)}
                className="h-12 rounded-xl border border-[#1F2937] bg-[#0E141B] font-display text-lg font-bold text-white active:bg-[#161E27]"
              >
                {k}
              </button>
            ))}
            <div />
            <button
              type="button"
              onClick={() => pressDigit('0')}
              className="h-12 rounded-xl border border-[#1F2937] bg-[#0E141B] font-display text-lg font-bold text-white active:bg-[#161E27]"
            >
              0
            </button>
            <button
              type="button"
              onClick={pressDelete}
              aria-label="Borrar dígito"
              className="grid h-12 place-items-center rounded-xl border border-[#1F2937] bg-[#0E141B] text-[#9CA3AF] active:bg-[#161E27]"
            >
              <Delete className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <button
            type="button"
            onClick={handleAction}
            disabled={busy || activeValue.length !== 4 || !configured}
            className="mt-4 h-12 w-full rounded-xl bg-[#FFC61A] text-sm font-black text-[#05080B] disabled:opacity-40"
          >
            {busy
              ? 'Verificando…'
              : isSetup
                ? step === 'confirm'
                  ? 'Crear mi PIN →'
                  : 'Continuar →'
                : 'Entrar →'}
          </button>
        </div>
      </section>
    </main>
  );
}
