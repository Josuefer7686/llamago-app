'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { negociosApi, type BusinessUiKind } from '../types';
import {
  IosButton,
  IOS_SPRING,
  OfficialLlamaLogo,
  iosInputCls,
  iosLabelCls,
} from '../IosPrimitives';

export function RegisterScreen({
  onAuthenticated,
  onNotify,
  onLoading,
}: {
  onAuthenticated: () => Promise<void>;
  onNotify: (title: string, subtitle?: string, tone?: 'gold' | 'emerald' | 'coral') => void;
  onLoading: (msg: string | null) => void;
}) {
  const [mode, setMode] = useState<'register' | 'login'>('login');
  const [businessKind, setBusinessKind] = useState<BusinessUiKind>('restaurant');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (mode === 'register' && ownerName.trim().length < 2) {
      setErr('Escribe tu nombre completo.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setErr('Escribe tu número de celular (8 dígitos, empieza con 6 o 7).');
      return;
    }
    if (password.length < 6) {
      setErr('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setBusy(true);
    onLoading(mode === 'register' ? 'Creando tu cuenta…' : 'Entrando a tu negocio…');
    const res = await negociosApi('/api/restaurant/auth', {
      action: mode,
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      password,
      businessType: businessKind === 'store' ? 'tienda' : 'restaurante',
    });
    setBusy(false);
    onLoading(null);

    if (!res.ok) {
      setErr(res.error || 'No se pudo continuar. Intenta de nuevo.');
      return;
    }

    onNotify(
      mode === 'register' ? '¡Cuenta creada!' : '¡Bienvenido a LlamaGO!',
      mode === 'register' ? 'Ahora configura permisos y ubicación.' : 'Cargando tu panel…',
      'emerald'
    );
    await onAuthenticated();
  };

  return (
    <div className="flex min-h-full flex-col px-6 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Top bar */}
      <div className="mb-4 flex items-center justify-between">
        {mode === 'register' ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => {
              setMode('login');
              setErr('');
            }}
            aria-label="Volver a entrar"
            className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-white/90 active:bg-white/10"
          >
            <ArrowLeft className="h-6 w-6 stroke-[1.9]" />
          </motion.button>
        ) : (
          <span className="h-10" />
        )}
        <span className="rounded-full border border-[#E5B84B]/22 bg-[#E5B84B]/12 px-3 py-1 text-[11.5px] font-semibold text-[#E5B84B]">
          LlamaGO Negocios
        </span>
      </div>

      {/* Logotipo oficial LlamaGO */}
      <motion.div
        initial={{ scale: 0.86, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={IOS_SPRING}
        className="mb-4"
      >
        <OfficialLlamaLogo size={60} rounded="rounded-[18px]" />
      </motion.div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.form
          key={mode}
          onSubmit={handleSubmit}
          initial={{ opacity: 0, x: mode === 'register' ? 14 : -14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: mode === 'register' ? -14 : 14 }}
          transition={IOS_SPRING}
          className="flex flex-1 flex-col"
        >
          <h1 className="text-[29px] font-bold leading-[1.12] tracking-[-0.03em] text-white">
            {mode === 'register' ? 'Registra tu negocio' : 'Entra a tu negocio'}
          </h1>
          <p className="mt-2 text-[14.5px] leading-snug text-[#9A9AA2]">
            {mode === 'register'
              ? 'Restaurantes y tiendas en LlamaGO. Registrarte y vender es gratis.'
              : 'Ingresa con tu número de celular y tu contraseña.'}
          </p>

          {/* Selector Restaurante / Tienda estilo iOS */}
          {mode === 'register' && (
            <div className="mt-5">
              <p className="mb-2 block text-[13.5px] font-medium text-[#D0D0D6]">
                ¿Qué tipo de negocio tienes?
              </p>
              <div className="relative grid grid-cols-2 gap-1.5 rounded-[18px] border border-white/10 bg-[#141418] p-1.5">
                {(
                  [
                    { id: 'restaurant', label: 'Restaurante', sub: 'Comida y platos', icon: UtensilsCrossed },
                    { id: 'store', label: 'Tienda', sub: 'Productos y stock', icon: ShoppingBag },
                  ] as const
                ).map(({ id, label, sub, icon: Icon }) => {
                  const active = businessKind === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setBusinessKind(id)}
                      className={`relative z-10 flex items-center gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition-colors ${
                        active ? 'text-[#0B0B0D]' : 'text-white/80'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="register-business-type-pill"
                          transition={IOS_SPRING}
                          className="absolute inset-0 -z-10 rounded-[13px] bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] shadow-[0_6px_18px_rgba(229,184,75,0.28)]"
                        />
                      )}
                      <Icon className="h-4.5 w-4.5 shrink-0" />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[14px] font-bold">{label}</span>
                        <span
                          className={`block truncate text-[11px] ${
                            active ? 'font-medium text-[#0B0B0D]/75' : 'text-[#8E8E96]'
                          }`}
                        >
                          {sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className={iosLabelCls}>Tu nombre</label>
                <input
                  className={`${iosInputCls} !h-[50px]`}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  autoComplete="name"
                  maxLength={60}
                  placeholder={businessKind === 'store' ? 'Ej: José Mamani' : 'Ej: María Pérez'}
                />
              </div>
            )}

            <div>
              <label className={iosLabelCls}>Número de celular</label>
              <div className="flex h-[50px] items-center rounded-[16px] border border-white/10 bg-[#141418] transition-colors duration-200 focus-within:border-[#E5B84B]/70 focus-within:bg-[#17171C]">
                <span className="flex h-full items-center pl-4 pr-3.5 text-[16px] font-medium text-white/90">
                  +591
                </span>
                <span className="h-6 w-px bg-white/12" aria-hidden />
                <input
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="7XXXXXXX"
                  className="h-full flex-1 bg-transparent px-3.5 text-[16px] text-white placeholder:text-[#7E7E85] outline-none"
                />
              </div>
            </div>

            <div>
              <label className={iosLabelCls}>Contraseña</label>
              <div className="relative flex h-[50px] items-center rounded-[16px] border border-white/10 bg-[#141418] transition-colors duration-200 focus-within:border-[#E5B84B]/70 focus-within:bg-[#17171C]">
                <input
                  type={showPw ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-full flex-1 bg-transparent pl-4 pr-12 text-[16px] text-white placeholder:text-[#7E7E85] outline-none"
                />
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.85 }}
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Ocultar contraseña' : 'Ver contraseña'}
                  className="absolute right-2 grid h-10 w-10 place-items-center rounded-xl text-[#9A9AA2]"
                >
                  {showPw ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </motion.button>
              </div>
              {mode === 'register' && (
                <p className="mt-1.5 text-[12px] text-[#8E8E96]">Mínimo 6 caracteres</p>
              )}
            </div>
          </div>

          {err && (
            <p
              role="alert"
              className="mt-4 rounded-[14px] border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-[13.5px] font-medium text-[#FCA5A5]"
            >
              {err}
            </p>
          )}

          <div className="mt-6 space-y-4">
            <IosButton type="submit" disabled={busy} className="!h-[54px]">
              {mode === 'register' ? 'Crear cuenta y continuar' : 'Entrar'}
            </IosButton>
            <p className="text-center text-[14.5px] text-[#9A9AA2]">
              {mode === 'register' ? '¿Ya tienes cuenta? ' : '¿Primera vez? '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'register' ? 'login' : 'register');
                  setErr('');
                }}
                className="font-semibold text-[#E5B84B] underline underline-offset-4 active:opacity-75"
              >
                {mode === 'register' ? 'Entrar' : 'Registrar mi negocio'}
              </button>
            </p>
          </div>
        </motion.form>
      </AnimatePresence>
    </div>
  );
}
