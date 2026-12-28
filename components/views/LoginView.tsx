'use client';

import { useEffect, useState } from 'react';
import { useAppStore, UserProfile } from '@/store/useAppStore';
import { apiService } from '@/services/apiService';
import {
  Smartphone,
  Check,
  AlertCircle,
  ArrowRight,
  Car,
  UtensilsCrossed,
  Package,
  ShieldCheck,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { IosToastOverlay } from '@/components/shared/IosToastOverlay';
import { IosSpinner } from '@/components/shared/IosSpinner';
import { motion, AnimatePresence } from 'motion/react';
import { APP_VERSION } from '@/lib/appVersion';

const LINES = [
  'Tu viaje listo en minutos',
  'Comida y tiendas a tu puerta',
  'Mandados rápidos en toda tu ciudad',
];

const SERVICES = [
  { icon: Car, label: 'Viajes', sub: 'Moto y auto' },
  { icon: UtensilsCrossed, label: 'Delivery', sub: 'Comida y más' },
  { icon: Package, label: 'Mandados', sub: 'Envíos al toque' },
] as const;

function RotatingLine() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % LINES.length), 2800);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="mt-3 h-7 text-center" aria-live="off">
      <AnimatePresence mode="wait">
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
          className="text-[15px] font-medium tracking-[-0.01em] text-white/75"
        >
          {LINES[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

export const LoginView = () => {
  const { setCurrentView, loginUser, resetNotice, dismissResetNotice } = useAppStore();

  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Iniciando sesión...');
  const [showSuccess, setShowSuccess] = useState(false);
  const [successTitle, setSuccessTitle] = useState('¡Bienvenido!');
  const [successSubtitle, setSuccessSubtitle] = useState('Sesión iniciada con éxito');
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(null);
  const [isFirstTimeUser, setIsFirstTimeUser] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal para pedir el número de celular en el primer registro
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    haptics.heavy();
    setIsLoading(true);
    setLoadingText('Conectando con Google...');
    setErrorMsg(null);

    try {
      const { profile, isFirstTime } = await apiService.loginWithGoogle();
      setPendingUser(profile);
      setIsFirstTimeUser(isFirstTime);
      setIsLoading(false);

      if (isFirstTime) {
        const cleanPhone = (profile.phone || '').replace(/[^0-9]/g, '');
        if (!profile.phone || cleanPhone.length < 8 || cleanPhone === '59170000000') {
          setShowPhoneModal(true);
        } else {
          setSuccessTitle('¡Bienvenido!');
          setSuccessSubtitle(`${profile.name}`);
          setShowSuccess(true);
        }
      } else {
        setSuccessTitle('¡Bienvenido de nuevo!');
        setSuccessSubtitle(`${profile.name}`);
        setShowSuccess(true);
      }
    } catch (err: unknown) {
      console.error('Google Sign-In Error:', err);
      setIsLoading(false);
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Inicio de sesión cancelado.');
      } else {
        setErrorMsg('No se pudo conectar con Google. Por favor intenta de nuevo.');
      }
    }
  };

  const handleSavePhone = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = phoneDigits.trim().replace(/[^0-9]/g, '');

    if (clean.length < 8) {
      setPhoneError('Ingresa un número de celular válido de 8 dígitos (ej. 76868110)');
      haptics.error();
      return;
    }

    if (!pendingUser) return;

    haptics.heavy();
    setSavingPhone(true);
    setPhoneError(null);

    try {
      const fullPhone = await apiService.updateUserPhone(pendingUser.id, clean);
      const updatedProfile: UserProfile = {
        ...pendingUser,
        phone: fullPhone,
        hasSelectedRole: false,
      };

      setPendingUser(updatedProfile);
      setSavingPhone(false);
      setShowPhoneModal(false);

      setSuccessTitle('¡Cuenta Lista!');
      setSuccessSubtitle(`Bienvenido a LlamaGO, ${updatedProfile.name}`);
      setShowSuccess(true);
    } catch (err) {
      console.error('Error guardando celular:', err);
      setSavingPhone(false);
      setPhoneError('Hubo un error al guardar el teléfono. Intenta nuevamente.');
    }
  };

  const handleSuccessFinished = () => {
    if (pendingUser) {
      const cleanPhone = (pendingUser.phone || '').replace(/[^0-9]/g, '');
      const hasPhone = cleanPhone.length >= 8 && cleanPhone !== '59170000000';
      const needsRoleSelection = isFirstTimeUser || !pendingUser.hasSelectedRole || !hasPhone;

      if (!needsRoleSelection) {
        loginUser(pendingUser, 'MAIN_APP');
        setCurrentView('MAIN_APP');
      } else {
        loginUser(pendingUser, 'ROLE_SELECTION');
        setCurrentView('ROLE_SELECTION');
      }
    }
  };

  return (
    <div className="relative flex h-full w-full select-none flex-col overflow-hidden bg-[#070807] text-white">
      {/* Fondo atmosférico estático y limpio (cero parpadeos en WebView Android) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div
          className="absolute left-1/2 top-[-12%] h-[420px] w-[420px] -translate-x-1/2 rounded-full opacity-90"
          style={{
            background:
              'radial-gradient(circle, rgba(252,234,13,0.17) 0%, rgba(252,234,13,0.05) 42%, transparent 72%)',
          }}
        />
        <div
          className="absolute bottom-[-18%] left-1/2 h-[360px] w-[460px] -translate-x-1/2 rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle, rgba(252,234,13,0.09) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            maskImage: 'radial-gradient(ellipse at 50% 28%, black 0%, transparent 68%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 50% 28%, black 0%, transparent 68%)',
          }}
        />
      </div>

      <IosToastOverlay
        isLoading={isLoading}
        loadingText={loadingText}
        showSuccess={showSuccess}
        successTitle={successTitle}
        successSubtitle={successSubtitle}
        onSuccessComplete={handleSuccessFinished}
      />

      <div className="relative z-10 flex h-full flex-col justify-between overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
        {/* Header superior sutil */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
          className="flex items-center justify-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5 py-1 text-[11px] font-semibold tracking-[0.06em] text-white/75">
            <span className="h-1.5 w-1.5 rounded-full bg-gold-primary" />
            BOLIVIA · EDICIÓN 2027
          </span>
        </motion.div>

        {/* Bloque central de marca + servicios */}
        <div className="mx-auto my-auto flex w-full max-w-sm flex-col items-center py-6">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
            className="relative"
          >
            <div
              className="pointer-events-none absolute -inset-4 rounded-[36px] opacity-60"
              style={{
                background:
                  'radial-gradient(circle, rgba(252,234,13,0.34) 0%, transparent 72%)',
              }}
              aria-hidden
            />
            <div className="relative h-28 w-28 overflow-hidden rounded-[28px] border border-gold-primary/40 bg-[#FCEA02] shadow-[0_20px_50px_-14px_rgba(252,234,13,0.45)]">
              <img
                src="/icon-512.png"
                alt="LlamaGO 2027"
                className="h-full w-full object-cover"
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.23, 1, 0.32, 1] }}
            className="mt-6 text-center"
          >
            <h1 className="font-display text-[36px] font-black leading-none tracking-[-0.04em] text-white">
              Llama<span className="text-gold-primary">GO</span>
            </h1>
            <RotatingLine />
          </motion.div>

          {/* 3 tarjetas limpias estilo iOS */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="mt-7 grid w-full grid-cols-3 gap-2.5"
          >
            {SERVICES.map(({ icon: Icon, label, sub }) => (
              <div
                key={label}
                className="flex flex-col items-center rounded-2xl border border-white/[0.08] bg-white/[0.035] px-2 py-3.5 text-center"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-primary/12 text-gold-primary">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
                </div>
                <span className="mt-2 text-[12px] font-bold tracking-tight text-white">
                  {label}
                </span>
                <span className="mt-0.5 text-[10px] font-medium text-white/50">
                  {sub}
                </span>
              </div>
            ))}
          </motion.div>

          {resetNotice && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              className="mt-5 w-full space-y-2 rounded-2xl border border-gold-primary/40 bg-gold-primary/10 p-4 text-sm text-white"
            >
              <p className="font-extrabold text-gold-primary">
                LlamaGO se reinició: versión {APP_VERSION}
              </p>
              <p className="text-xs leading-relaxed text-white/70">
                Hicimos un reinicio general de la aplicación por temas de seguridad y mejoras, así que tu sesión se cerró. Inicia sesión de nuevo para continuar.
              </p>
              <button
                type="button"
                onClick={dismissResetNotice}
                className="min-h-10 rounded-xl bg-gold-primary px-4 text-xs font-black text-[#070807]"
              >
                Entendido
              </button>
            </motion.div>
          )}

          {errorMsg && (
            <div className="mt-5 flex w-full items-center gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Zona inferior de acción (botón Google sólido, sin shimmer ni parpadeos) */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="mx-auto w-full max-w-sm space-y-3.5"
        >
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="flex min-h-[56px] w-full touch-manipulation items-center justify-between rounded-2xl border border-white/80 bg-white px-5 text-[15px] font-bold tracking-[-0.01em] text-[#0B0B0A] shadow-[0_12px_32px_-12px_rgba(252,234,13,0.38)] transition-transform duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
          >
            <span className="flex items-center gap-3">
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden>
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
              <span>Continuar con Google</span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#0B0B0A]">
              <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-white/50">
            <ShieldCheck className="h-3.5 w-3.5 text-gold-primary/80" />
            <span>Acceso seguro en 1 toque · Términos de LlamaGO Bolivia</span>
          </div>

          <p className="pt-1 text-center text-[10px] font-semibold tracking-[0.22em] text-white/35">
            RIBERALTA · SANTA CRUZ · BOLIVIA
          </p>
        </motion.div>
      </div>

      {/* MODAL CUPERTINO PARA PEDIR EL CELULAR EN EL PRIMER REGISTRO */}
      <AnimatePresence>
        {showPhoneModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 16 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="relative w-full max-w-sm space-y-4 overflow-hidden rounded-3xl border border-white/[0.12] bg-[#121311] p-6 text-center shadow-2xl"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-primary/40 bg-gold-primary/15 text-gold-primary">
                <Smartphone className="h-7 w-7 stroke-[2.1]" />
              </div>

              <div>
                <h3 className="text-lg font-bold tracking-tight text-white">
                  ¡Casi listo, {pendingUser?.name?.split(' ')[0]}!
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-white/65">
                  Ingresa tu celular para coordinar tus viajes y entregas con tu conductor.
                </p>
              </div>

              {phoneError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                  {phoneError}
                </div>
              )}

              <form onSubmit={handleSavePhone} className="space-y-4">
                <div className="relative flex items-center overflow-hidden rounded-2xl border border-white/[0.14] bg-white/[0.05] transition focus-within:border-gold-primary">
                  <div className="flex select-none items-center gap-1.5 border-r border-white/[0.1] px-3.5 py-3.5 text-sm font-bold text-gold-primary">
                    <span>🇧🇴</span>
                    <span>+591</span>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    autoFocus
                    value={phoneDigits}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 8);
                      setPhoneDigits(val);
                      if (phoneError) setPhoneError(null);
                    }}
                    placeholder="76868110"
                    className="w-full bg-transparent px-4 py-3 font-mono text-lg font-bold tracking-widest text-white placeholder-white/30 focus:outline-none"
                    style={{ fontSize: '18px' }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingPhone || phoneDigits.length < 8}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-gold-primary text-sm font-extrabold text-[#070807] transition active:scale-[0.98] disabled:opacity-40"
                >
                  {savingPhone ? (
                    <IosSpinner size="sm" color="dark" />
                  ) : (
                    <>
                      <Check className="h-4 w-4 stroke-[3]" />
                      <span>Guardar y continuar</span>
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
