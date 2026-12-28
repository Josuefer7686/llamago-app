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
  MapPin,
  Clock,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { IosToastOverlay } from '@/components/shared/IosToastOverlay';
import { IosSpinner } from '@/components/shared/IosSpinner';
import { motion, AnimatePresence } from 'motion/react';
import { APP_VERSION } from '@/lib/appVersion';

type PillarId = 'viajes' | 'delivery' | 'mandados';

const PILLARS: Array<{
  id: PillarId;
  icon: typeof Car;
  label: string;
  headline: string;
  detail: string;
  meta: string;
  badge: string;
}> = [
  {
    id: 'viajes',
    icon: Car,
    label: 'Viajes',
    headline: 'Mototaxi, auto y motocar al instante',
    detail: 'Tarifas claras antes de subir, mapa en vivo y llamada directa dentro de la app.',
    meta: 'Llega en ~3 min',
    badge: 'GPS en vivo',
  },
  {
    id: 'delivery',
    icon: UtensilsCrossed,
    label: 'Delivery',
    headline: 'Tus restaurantes y tiendas favoritas',
    detail: 'Pide comida, farmacia o antojos en 2 toques con pago rápido por QR.',
    meta: 'Envío desde Bs 6',
    badge: 'Comida y Tiendas',
  },
  {
    id: 'mandados',
    icon: Package,
    label: 'Mandados',
    headline: 'Envía llaves, compras o paquetes',
    detail: 'Un repartidor verificado recoge y entrega puerta a puerta con seguimiento real.',
    meta: 'Puerta a puerta',
    badge: 'Verificado',
  },
];

export const LoginView = () => {
  const { setCurrentView, loginUser, resetNotice, dismissResetNotice } = useAppStore();

  const [activePillar, setActivePillar] = useState<number>(0);
  const [userInteracted, setUserInteracted] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Conectando con Google...');
  const [showSuccess, setShowSuccess] = useState(false);
  const [successTitle, setSuccessTitle] = useState('¡Bienvenido!');
  const [successSubtitle, setSuccessSubtitle] = useState('Sesión iniciada con éxito');
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(null);
  const [isFirstTimeUser, setIsFirstTimeUser] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal Cupertino para pedir el número de celular en el primer registro
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // Auto-rotación suave del selector iOS (se pausa si el usuario toca una pestaña)
  useEffect(() => {
    if (userInteracted) return;
    const id = window.setInterval(() => {
      setActivePillar((prev) => (prev + 1) % PILLARS.length);
    }, 3600);
    return () => window.clearInterval(id);
  }, [userInteracted]);

  const currentPillar = PILLARS[activePillar];
  const PillarIcon = currentPillar.icon;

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
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      className="relative flex h-full w-full select-none flex-col overflow-hidden bg-[#060706] text-white"
    >
      {/* Fondo cinematográfico negro + dorado pulido (estático en GPU, cero parpadeos) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div
          className="absolute left-1/2 top-[-18%] h-[460px] w-[460px] -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(252,234,13,0.19) 0%, rgba(252,234,13,0.06) 44%, transparent 72%)',
          }}
        />
        <div
          className="absolute bottom-[-16%] left-1/2 h-[340px] w-[460px] -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(252,234,13,0.11) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
            maskImage: 'radial-gradient(ellipse at 50% 24%, black 0%, transparent 65%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 50% 24%, black 0%, transparent 65%)',
          }}
        />
      </div>

      {/* HUD iOS de carga y éxito */}
      <IosToastOverlay
        isLoading={isLoading}
        loadingText={loadingText}
        showSuccess={showSuccess}
        successTitle={successTitle}
        successSubtitle={successSubtitle}
        onSuccessComplete={handleSuccessFinished}
      />

      <div className="relative z-10 flex h-full flex-col justify-between overflow-y-auto overflow-x-hidden overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
        {/* Barra superior minimalista estilo iOS */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.45 }}
          className="flex items-center justify-center pt-1"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.04] px-3.5 py-1.5 backdrop-blur-md">
            <MapPin className="h-3.5 w-3.5 text-gold-primary" />
            <span className="text-[11px] font-semibold tracking-[0.03em] text-white/80">
              Bolivia
            </span>
          </div>
        </motion.header>

        {/* Bloque Hero + Botón Google arriba + Showcase interactivo abajo */}
        <div className="mx-auto my-auto flex w-full max-w-sm flex-col items-center py-4">
          {/* Ícono oficial 2027 en squircle iOS */}
          <motion.div
            initial={{ opacity: 0, scale: 0.86, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.55 }}
            className="relative"
          >
            <div
              className="pointer-events-none absolute -inset-5 rounded-[40px]"
              style={{
                background:
                  'radial-gradient(circle, rgba(252,234,13,0.34) 0%, transparent 70%)',
              }}
              aria-hidden
            />
            <div className="relative h-[100px] w-[100px] overflow-hidden rounded-[26px] border border-gold-primary/45 bg-[#FCEA02] shadow-[0_24px_56px_-14px_rgba(252,234,13,0.48)]">
              <img
                src="/icon-512.png"
                alt="LlamaGO 2027"
                className="h-full w-full object-cover"
              />
            </div>
          </motion.div>

          {/* Marca + subtítulo con tracking óptico */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.5, delay: 0.08 }}
            className="mt-4 text-center"
          >
            <h1 className="font-display text-[38px] font-black leading-none tracking-[-0.045em] text-white">
              Llama<span className="text-gold-primary">GO</span>
            </h1>
            <p className="mt-2 text-[14px] font-medium tracking-[-0.01em] text-white/60">
              Pide, viaja y disfruta en un solo lugar.
            </p>
          </motion.div>

          {/* Aviso de reinicio o error */}
          {resetNotice && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              className="mt-4 w-full space-y-2 rounded-2xl border border-gold-primary/40 bg-gold-primary/10 p-4 text-sm text-white"
            >
              <p className="font-extrabold text-gold-primary">
                LlamaGO se actualizó a la versión {APP_VERSION}
              </p>
              <p className="text-xs leading-relaxed text-white/70">
                Por seguridad cerramos la sesión anterior. Inicia sesión con Google para continuar.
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
            <div className="mt-4 flex w-full items-center gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Botón Google protagonista arriba (100 % sólido, cero shimmer ni parpadeos) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.48, delay: 0.14 }}
            className="mt-6 w-full rounded-[24px] border border-white/[0.09] bg-white/[0.04] p-3 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoading}
              className="flex min-h-[56px] w-full touch-manipulation items-center justify-between rounded-[18px] bg-white px-4 text-[15px] font-bold tracking-[-0.01em] text-[#0B0B0A] shadow-[0_10px_28px_-10px_rgba(252,234,13,0.42)] transition-transform duration-100 ease-out active:scale-[0.975] disabled:opacity-65"
            >
              <span className="flex items-center gap-3 pl-1">
                {isLoading ? (
                  <IosSpinner size="sm" color="dark" />
                ) : (
                  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden>
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                )}
                <span>{isLoading ? 'Conectando...' : 'Continuar con Google'}</span>
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#0B0B0A]">
                <ArrowRight className="h-4 w-4" aria-hidden />
              </span>
            </button>

            <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-white/55">
              <ShieldCheck className="h-3.5 w-3.5 text-gold-primary/85" />
              <span>Acceso en 1 toque · Términos de LlamaGO Bolivia</span>
            </div>
          </motion.div>

          {/* Control segmentado estilo iOS + Tarjeta Glass interactiva */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.5, delay: 0.2 }}
            className="mt-5 w-full space-y-2.5"
          >
            {/* Segmented Control iOS */}
            <div
              role="tablist"
              aria-label="Servicios de LlamaGO"
              className="grid grid-cols-3 rounded-[18px] border border-white/[0.08] bg-white/[0.04] p-1 backdrop-blur-xl"
            >
              {PILLARS.map((item, idx) => {
                const Icon = item.icon;
                const selected = idx === activePillar;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      haptics.selection();
                      setUserInteracted(true);
                      setActivePillar(idx);
                    }}
                    className={`relative flex min-h-[38px] touch-manipulation items-center justify-center gap-1.5 rounded-[13px] px-2 text-[12px] font-bold transition-colors ${
                      selected ? 'text-[#070807]' : 'text-white/65'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="login-ios-segment"
                        transition={{ type: 'spring', bounce: 0, duration: 0.34 }}
                        className="absolute inset-0 rounded-[13px] bg-gold-primary shadow-[0_6px_18px_-6px_rgba(252,234,13,0.65)]"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" strokeWidth={2.3} />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tarjeta Translúcida Glass que cambia suavemente */}
            <div className="relative min-h-[108px] overflow-hidden rounded-[22px] border border-white/[0.09] bg-white/[0.04] p-4 backdrop-blur-2xl">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentPillar.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
                  className="space-y-2"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold-primary/15 text-gold-primary">
                      <PillarIcon className="h-4 w-4" strokeWidth={2.2} />
                    </div>
                    <h2 className="text-[14px] font-bold tracking-[-0.015em] text-white">
                      {currentPillar.headline}
                    </h2>
                  </div>

                  <p className="text-[12.5px] leading-[1.45] text-white/65">
                    {currentPillar.detail}
                  </p>

                  <div className="flex items-center justify-between pt-0.5 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-gold-primary/90">
                      <Clock className="h-3 w-3" />
                      {currentPillar.meta}
                    </span>
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.05] px-2.5 py-0.5 text-[10px] text-white/75">
                      {currentPillar.badge}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </div>

        {/* Pie minimalista */}
        <p className="pt-2 text-center text-[10px] font-semibold tracking-[0.22em] text-white/35">
          RIBERALTA · SANTA CRUZ · BY JEFAR
        </p>
      </div>

      {/* MODAL CUPERTINO PARA PEDIR EL CELULAR EN EL PRIMER REGISTRO */}
      <AnimatePresence>
        {showPhoneModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 16 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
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
    </motion.div>
  );
};
