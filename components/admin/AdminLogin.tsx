'use client';

import { useState } from 'react';
import { Crown, Lock, MessageCircle, ShieldCheck } from 'lucide-react';
import { notifyNativeSessionReady, type ClientRole } from '@/lib/adminBridge';

export interface LoginSession {
  role: ClientRole;
  user: 'fernando' | 'eric';
  name: string;
  title: string;
}

interface AdminLoginProps {
  configured: boolean;
  managerConfigured?: boolean;
  onSuccess: (session: LoginSession) => void;
}

const PROFILES: {
  id: 'fernando' | 'eric';
  name: string;
  badge: string;
  initials: string;
  role: ClientRole;
}[] = [
  {
    id: 'fernando',
    name: 'Josué Fernando',
    badge: 'Admin',
    initials: 'JF',
    role: 'ADMIN',
  },
  {
    id: 'eric',
    name: 'Eric',
    badge: 'Manager y Asesor',
    initials: 'ER',
    role: 'MANAGER',
  },
];

/**
 * Pantalla 1: "¿Quién está entrando?" (selector de perfiles estilo Netflix + barra inferior de contraseña).
 */
export function AdminLogin({ configured, managerConfigured = true, onSuccess }: AdminLoginProps) {
  const [selected, setSelected] = useState<'fernando' | 'eric'>('fernando');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedEnabled = selected === 'fernando' ? configured : managerConfigured;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy || !selectedEnabled) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: selected, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok && json.session) {
        notifyNativeSessionReady(json.session.role, json.session.user);
        onSuccess(json.session as LoginSession);
      } else {
        setError(json.error || 'Contraseña incorrecta.');
      }
    } catch {
      setError('Sin conexión. Revisa tu internet e intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-full flex-col justify-between overflow-hidden bg-[#05080B] px-5 pb-6 pt-10 text-white">
      {/* Resplandor dorado ambiental sutil */}
      <div
        aria-hidden
        className="pointer-events-none fixed left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFC61A]/[0.08] blur-[90px]"
      />

      {/* Cabecera LlamaGO Panel */}
      <header className="relative z-10 flex items-center gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#FFC61A] shadow-[0_0_24px_rgba(255,198,26,0.3)]">
          <img src="/logo.png" alt="LlamaGO" className="h-9 w-9 object-contain" />
        </div>
        <div className="leading-tight">
          <p className="font-display text-lg font-extrabold tracking-tight text-white">LlamaGO</p>
          <p className="text-xs font-medium text-white/55">Panel</p>
        </div>
      </header>

      {/* Selector de perfiles estilo Netflix */}
      <section className="relative z-10 mx-auto my-auto w-full max-w-sm py-8 text-center">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
          ¿Quién está entrando?
        </h1>

        <div className="mt-7 grid grid-cols-2 gap-4">
          {PROFILES.map((p) => {
            const active = selected === p.id;
            const isAdmin = p.id === 'fernando';
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelected(p.id);
                  setError('');
                  setPassword('');
                }}
                aria-pressed={active}
                className={`group relative flex flex-col items-center rounded-[24px] border px-3 py-5 backdrop-blur-xl transition-all duration-200 active:scale-[0.97] ${
                  active
                    ? isAdmin
                      ? 'border-[#FFC61A]/80 bg-[#0B1116]/85 shadow-[0_0_30px_rgba(255,198,26,0.18)]'
                      : 'border-emerald-400/70 bg-[#0B1116]/85 shadow-[0_0_28px_rgba(34,197,94,0.16)]'
                    : 'border-white/10 bg-[#0B1116]/60 opacity-75 hover:opacity-100'
                }`}
              >
                {/* Insignia de esquina */}
                <span
                  className={`absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full border ${
                    isAdmin
                      ? 'border-[#FFC61A]/40 bg-[#FFC61A]/15 text-[#FFD84D]'
                      : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {isAdmin ? <Crown className="h-3.5 w-3.5" aria-hidden /> : <MessageCircle className="h-3.5 w-3.5" aria-hidden />}
                </span>

                {/* Avatar circular */}
                <div
                  className={`grid h-16 w-16 place-items-center rounded-full border-2 font-display text-xl font-extrabold tracking-tight ${
                    isAdmin
                      ? 'border-[#FFC61A]/70 bg-gradient-to-br from-[#FFC61A]/25 to-[#0B1116] text-[#FFD84D]'
                      : 'border-emerald-400/60 bg-gradient-to-br from-emerald-500/25 to-[#0B1116] text-emerald-200'
                  }`}
                >
                  {p.initials}
                </div>

                <span className="mt-3.5 text-sm font-bold leading-snug text-white">{p.name}</span>

                <span
                  className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isAdmin
                      ? 'bg-[#FFC61A]/15 text-[#FFD84D]'
                      : 'bg-white/[0.08] text-white/75'
                  }`}
                >
                  {isAdmin && <ShieldCheck className="h-3 w-3" aria-hidden />}
                  {p.badge}
                </span>
              </button>
            );
          })}
        </div>

        {!configured && (
          <p className="mt-5 rounded-2xl border border-[#FFC61A]/30 bg-[#FFC61A]/10 p-3.5 text-xs leading-relaxed text-[#FFD84D]">
            Faltan las variables <code className="font-mono">ADMIN_PANEL_PASSWORD</code> y{' '}
            <code className="font-mono">ADMIN_SESSION_SECRET</code> en el servidor.
          </p>
        )}
        {configured && selected === 'eric' && !managerConfigured && (
          <p className="mt-5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-200">
            Falta configurar <code className="font-mono">MANAGER_PANEL_PASSWORD</code> en el servidor para habilitar el perfil de Eric.
          </p>
        )}
      </section>

      {/* Barra inferior translúcida de contraseña + botón Entrar */}
      <form
        onSubmit={submit}
        className="relative z-10 mx-auto w-full max-w-sm rounded-[26px] border border-white/10 bg-[#0B1116]/80 p-3 backdrop-blur-2xl shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)]"
      >
        {error && (
          <p role="alert" className="mb-2.5 px-2 text-center text-xs font-medium text-rose-300">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2.5">
          <div className="relative min-w-0 flex-1">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45"
              aria-hidden
            />
            <input
              id="admin-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={`Clave de ${selected === 'fernando' ? 'Admin' : 'Eric'}`}
              autoComplete="current-password"
              disabled={!selectedEnabled}
              className="h-12 w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-3 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-[#FFC61A]/60 disabled:opacity-40"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !password || !selectedEnabled}
            className="h-12 shrink-0 rounded-2xl bg-[#FFC61A] px-6 text-sm font-black text-[#05080B] shadow-[0_0_24px_rgba(255,198,26,0.28)] transition active:scale-[0.97] disabled:opacity-40"
          >
            {busy ? '…' : 'Entrar'}
          </button>
        </div>
      </form>
    </main>
  );
}
