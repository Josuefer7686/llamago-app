'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

const DIRECT_APK_URL =
  'https://github.com/Josuefer7686/llamago-app/releases/download/v1.0.13/LlamaGO-v1.0.13.apk';

export default function DescargarApkPage() {
  const [apkUrl, setApkUrl] = useState<string>(DIRECT_APK_URL);
  const [apkSizeMb, setApkSizeMb] = useState<number>(0);
  const [versionName, setVersionName] = useState<string>('1.0.13');
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/app-version?app=passenger', { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (data?.apkUrl) setApkUrl(data.apkUrl);
        if (Number(data?.apkSizeMb) > 0) setApkSizeMb(Number(data.apkSizeMb));
        if (data?.versionName) setVersionName(String(data.versionName));
      } catch {
        /* keep direct link */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDownload = () => {
    window.location.href = apkUrl || DIRECT_APK_URL;
  };

  const scrollToInstall = () => {
    const el = document.getElementById('instalar');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main
      ref={scrollRef}
      className="relative h-[100dvh] w-full overflow-x-hidden overflow-y-auto overscroll-contain bg-[#070707] text-white [-webkit-overflow-scrolling:touch]"
    >
      <Backdrop />

      <Header onDownload={handleDownload} loading={loading} />

      <div className="relative z-10 mx-auto w-full max-w-6xl px-5 pb-20 pt-8 sm:px-8 lg:pt-12">
        {/* Hero */}
        <section className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          <motion.div
            initial="hidden"
            animate="show"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } },
            }}
            className="flex flex-col items-start"
          >
            <motion.div variants={fadeUp}>
              <span className="inline-flex items-center gap-2 rounded-full border border-gold-primary/25 bg-gold-primary/[0.06] px-3.5 py-1.5 backdrop-blur">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold-primary/70" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-gold-primary" />
                </span>
                <span className="text-[13px] font-medium text-white/90">Solo para Android</span>
              </span>
            </motion.div>

            <motion.h1
              variants={fadeUp}
              className="mt-6 font-display text-[2.6rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-[4.25rem]"
            >
              Descarga la app
              <br />
              de{' '}
              <span className="relative inline-block">
                <span className="bg-gradient-to-r from-gold-primary via-gold-light to-gold-primary bg-clip-text text-transparent">
                  LlamaGO
                </span>
                <span className="pointer-events-none absolute -inset-x-2 bottom-1 -z-10 h-3 rounded-full bg-gold-primary/25 blur-xl" />
              </span>
            </motion.h1>

            <motion.p
              variants={fadeUp}
              className="mt-5 max-w-md text-[17px] leading-relaxed text-white/55 sm:text-lg"
            >
              Instala la app en tu celular y recibe una experiencia más rápida, estable y
              cómoda.
            </motion.p>

            <motion.div variants={fadeUp} className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }}
                onClick={handleDownload}
                disabled={loading}
                className="group relative inline-flex h-14 items-center justify-center gap-3 overflow-hidden rounded-full bg-gradient-to-b from-gold-light to-gold-primary px-7 text-[16px] font-bold text-black shadow-[0_12px_44px_-10px_rgba(252,234,13,0.7)] disabled:opacity-70"
                style={{ touchAction: 'manipulation' }}
              >
                {!reduceMotion && (
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-18deg] bg-white/50 blur-md"
                    animate={{ x: ['0%', '520%'] }}
                    transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 1.6, ease: 'easeInOut' }}
                  />
                )}
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span className="relative">{loading ? 'Preparando…' : 'Descargar APK'}</span>
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }}
                onClick={scrollToInstall}
                className="inline-flex h-14 items-center justify-center gap-3 rounded-full border border-white/[0.12] bg-white/[0.05] px-7 text-[16px] font-semibold text-white backdrop-blur transition-colors active:bg-white/10"
                style={{ touchAction: 'manipulation' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
                Guía de instalación
              </motion.button>
            </motion.div>

            <motion.div
              variants={fadeUp}
              className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-white/45"
            >
              <span className="inline-flex items-center gap-1.5">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
                Descarga segura desde nuestros servidores oficiales
              </span>
              <span className="h-1 w-1 rounded-full bg-white/20" />
              <span>Gratis</span>
              <span className="h-1 w-1 rounded-full bg-white/20" />
              <span>Android 8+</span>
              {apkSizeMb > 0 && (
                <>
                  <span className="h-1 w-1 rounded-full bg-white/20" />
                  <span>{apkSizeMb} MB</span>
                </>
              )}
            </motion.div>

            <motion.p variants={fadeUp} className="mt-2 text-[12px] text-white/30">
              Versión {versionName}
            </motion.p>
          </motion.div>

          <PhoneMockup reduceMotion={!!reduceMotion} />
        </section>

        {/* Features */}
        <section className="mt-24">
          <SectionHeading
            eyebrow="¿Por qué instalar la app?"
            title="Todo LlamaGO, ahora nativo"
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <FeatureCard
              delay={0}
              icon={
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              }
              title="Notificaciones al instante"
              text="Entérate de tu viaje o pedido al segundo, aunque tengas la app cerrada."
            />
            <FeatureCard
              delay={0.08}
              icon={
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              }
              title="Mejor rendimiento"
              text="Más fluida y ligera, pensada para que el mapa y los viajes respondan rápido."
            />
            <FeatureCard
              delay={0.16}
              icon={
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
              }
              title="Acceso rápido"
              text="Abre LlamaGO desde tu pantalla de inicio en un toque, como cualquier app."
            />
          </div>
        </section>

        {/* Install steps */}
        <section id="instalar" className="mt-24 scroll-mt-24">
          <SectionHeading eyebrow="En 4 pasos" title="Cómo instalar LlamaGO" />
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {[
              { t: 'Descarga el archivo', d: 'Toca “Descargar APK” y espera a que termine la descarga.' },
              { t: 'Ábrelo', d: 'Entra desde tus notificaciones o desde la carpeta Descargas.' },
              { t: 'Permite la instalación', d: 'Si tu teléfono lo pide, activa “Permitir de esta fuente”.' },
              { t: 'Inicia sesión', d: 'Abre LlamaGO y entra con tu cuenta de siempre.' },
            ].map((step, i) => (
              <motion.div
                key={step.t}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.5, delay: i * 0.06 }}
                className="flex items-start gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.035] p-5 backdrop-blur"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-primary text-sm font-bold text-black shadow-[0_0_20px_rgba(252,234,13,0.35)]">
                  {i + 1}
                </span>
                <div>
                  <p className="font-display text-[15px] font-semibold">{step.t}</p>
                  <p className="mt-1 text-sm leading-relaxed text-white/45">{step.d}</p>
                </div>
              </motion.div>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-white/35">
            Tu cuenta, saldo y viajes se mantienen. La descarga es segura y proviene de
            nuestros servidores oficiales.
          </p>
        </section>

        {/* Final CTA */}
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.6 }}
          className="relative mt-24 overflow-hidden rounded-[28px] border border-gold-primary/20 bg-gradient-to-b from-gold-primary/[0.10] to-transparent p-8 text-center sm:p-12"
        >
          <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-gold-primary/25 blur-3xl" />
          <div className="relative">
            <img
              src="/logo.png"
              alt="LlamaGO"
              className="mx-auto h-16 w-16 rounded-2xl shadow-[0_10px_30px_-8px_rgba(252,234,13,0.5)]"
            />
            <h2 className="mt-5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              ¿Listo para viajar?
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-white/50">
              Descarga la app y pide tu mototaxi, delivery o viaje interprovincial en segundos.
            </p>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }}
              onClick={handleDownload}
              className="mt-7 inline-flex h-13 items-center justify-center gap-2.5 rounded-full bg-gold-primary px-8 py-3.5 text-[15px] font-bold text-black shadow-[0_12px_40px_-10px_rgba(252,234,13,0.65)]"
              style={{ touchAction: 'manipulation' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Descargar APK
            </motion.button>
          </div>
        </motion.section>

        {/* Footer */}
        <footer className="mt-16 flex flex-col items-center gap-3 text-center">
          <p className="inline-flex items-center gap-2 text-xs text-white/40">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/20 text-[10px]">
              i
            </span>
            Al continuar, descargarás la versión para Android.
          </p>
          <p className="text-sm">
            <span className="font-bold text-gold-primary">LlamaGO</span>
            <span className="text-white/50"> · Pide, viaja y disfruta.</span>
          </p>
          <p className="max-w-xs text-[11px] leading-relaxed text-white/25">
            ¿Usas iPhone? Entra a llamago.vercel.app desde Safari y agrega LlamaGO a tu
            pantalla de inicio.
          </p>
        </footer>
      </div>
    </main>
  );
}

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, bounce: 0, duration: 0.55 },
  },
};

function Backdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(252,234,13,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(252,234,13,0.06) 1px, transparent 1px)',
          backgroundSize: '54px 54px',
          maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black 40%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black 40%, transparent 100%)',
        }}
      />
      <div
        className="absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full opacity-30 blur-[110px]"
        style={{ background: 'radial-gradient(circle, #FCEA0D 0%, transparent 65%)' }}
      />
      <div
        className="absolute left-[-10%] top-1/3 h-[420px] w-[420px] rounded-full opacity-15 blur-[100px]"
        style={{ background: 'radial-gradient(circle, #FFF25C 0%, transparent 65%)' }}
      />
      <div
        className="absolute -bottom-48 left-1/3 h-[520px] w-[520px] rounded-full opacity-[0.12] blur-[120px]"
        style={{ background: 'radial-gradient(circle, #FCEA0D 0%, transparent 65%)' }}
      />
      <svg className="absolute inset-0 h-full w-full opacity-[0.25]" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <path d="M980 -50 Q 1180 180 1010 420 T 1120 900" stroke="#FCEA0D" strokeWidth="1.4" fill="none" opacity="0.55" />
        <path d="M760 -50 Q 940 150 800 370 T 900 900" stroke="#FFF25C" strokeWidth="1" fill="none" opacity="0.35" />
      </svg>
    </div>
  );
}

function Header({ onDownload, loading }: { onDownload: () => void; loading: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#070707]/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="LlamaGO" className="h-9 w-9 rounded-xl" />
          <div className="leading-none">
            <p className="font-display text-[17px] font-black tracking-tight">LlamaGO</p>
            <p className="mt-0.5 text-[9px] font-semibold tracking-[0.14em] text-gold-primary/80">
              PIDE, VIAJA Y DISFRUTA
            </p>
          </div>
        </div>
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={onDownload}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-full bg-gold-primary px-4 py-2 text-[13px] font-bold text-black disabled:opacity-70"
          style={{ touchAction: 'manipulation' }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Descargar
        </motion.button>
      </div>
    </header>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.5 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
      className="text-center"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-primary/80">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
    </motion.div>
  );
}

function FeatureCard({
  icon,
  title,
  text,
  delay,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      whileHover={{ y: -5 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.5, delay }}
      className="group rounded-2xl border border-white/[0.07] bg-white/[0.035] p-6 backdrop-blur transition-colors hover:border-gold-primary/25 hover:bg-white/[0.05]"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gold-primary/[0.12] text-gold-primary ring-1 ring-inset ring-gold-primary/20 transition-colors group-hover:bg-gold-primary group-hover:text-black">
        {icon}
      </div>
      <p className="mt-4 font-display text-[15px] font-semibold">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-white/45">{text}</p>
    </motion.div>
  );
}

function PhoneMockup({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 50, rotate: 6 }}
      animate={{ opacity: 1, y: 0, rotate: 4 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.9, delay: 0.25 }}
      className="relative mx-auto flex justify-center lg:justify-end"
    >
      <div className="absolute inset-0 -z-10 mx-auto h-[520px] w-[300px] rounded-[60px] bg-gold-primary/15 blur-[70px]" />

      {/* floating chips */}
      <FloatingChip
        reduceMotion={reduceMotion}
        className="-left-2 top-16 hidden sm:flex"
        delay={0}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </span>
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-white">Viaje aceptado</p>
          <p className="text-[10px] text-white/50">Tu mototaxi está en camino</p>
        </div>
      </FloatingChip>

      <FloatingChip
        reduceMotion={reduceMotion}
        className="-right-3 bottom-24 hidden sm:flex"
        delay={1.4}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold-primary/15 text-gold-primary">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.8 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z" />
          </svg>
        </span>
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-white">4.9 · Excelente</p>
          <p className="text-[10px] text-white/50">Conductores verificados</p>
        </div>
      </FloatingChip>

      <motion.div
        animate={reduceMotion ? undefined : { y: [0, -10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="relative"
      >
        <div className="relative h-[566px] w-[278px] rounded-[46px] border border-white/10 bg-gradient-to-b from-[#232323] to-[#050505] p-[9px] shadow-[0_40px_100px_-30px_rgba(0,0,0,0.9),0_0_40px_-10px_rgba(252,234,13,0.18)]">
          <div className="relative h-full w-full overflow-hidden rounded-[38px] bg-[#0A0A0A]">
            {/* dynamic island */}
            <div className="absolute left-1/2 top-2.5 z-30 h-[22px] w-[86px] -translate-x-1/2 rounded-full bg-black" />

            {/* status bar */}
            <div className="flex items-center justify-between px-5 pt-3 text-[10px] font-semibold text-white/90">
              <span>20:41</span>
              <div className="flex items-center gap-1.5">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3a4.24 4.24 0 0 0-6 0zm-4-4l2 2a7.07 7.07 0 0 1 10 0l2-2C15.14 9.14 8.87 9.14 5 13z" />
                </svg>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="2" y="7" width="18" height="10" rx="2.5" />
                  <rect x="20.5" y="10" width="1.5" height="4" rx="0.75" />
                </svg>
              </div>
            </div>

            {/* app header */}
            <div className="mt-2 flex items-center justify-between px-4">
              <div className="flex items-center gap-1.5">
                <img src="/logo.png" alt="" className="h-5 w-5 rounded-md" />
                <span className="font-display text-[10px] font-black text-gold-primary">LlamaGO</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06]">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                    <rect x="3" y="6" width="18" height="13" rx="2" />
                    <path d="M3 10h18M8 6V4M16 6V4" />
                  </svg>
                </div>
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06]">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </div>
              </div>
            </div>

            {/* search bar */}
            <div className="mx-3.5 mt-2.5 flex items-center gap-2 rounded-xl bg-white/[0.06] px-2.5 py-2">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2.5">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span className="flex-1 text-[10px] text-white/55">¿A dónde quieres ir?</span>
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gold-primary">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.8">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M21 21l-4.3-4.3" />
                </svg>
              </div>
            </div>

            {/* promo */}
            <div className="mx-3.5 mt-2.5 flex items-center gap-2.5 rounded-xl border border-gold-primary/25 bg-gold-primary/[0.06] px-2.5 py-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold-primary/15">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                  <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
                  <path d="M7 2v20M14 2v7a2 2 0 0 0 2 2h4" />
                  <path d="M14 2v20" />
                </svg>
              </div>
              <div className="flex-1 leading-tight">
                <p className="text-[9.5px] font-semibold text-white">¿Hambre? Pide delivery</p>
                <p className="text-[8px] text-white/45">Restaurantes de Riberalta, a tu puerta</p>
              </div>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2.5">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </div>

            {/* map */}
            <div className="relative mx-3.5 mt-2.5 h-[224px] overflow-hidden rounded-xl bg-[#0F1612]">
              <div className="absolute inset-0 opacity-50">
                <div className="absolute left-0 top-[46%] h-[2px] w-full -rotate-[14deg] bg-gold-primary/35" />
                <div className="absolute left-0 top-[30%] h-[1.5px] w-full rotate-[9deg] bg-gold-primary/25" />
                <div className="absolute left-[55%] top-0 h-full w-[2px] -translate-x-1/2 rotate-[16deg] bg-gold-primary/30" />
                <div className="absolute left-[28%] top-0 h-full w-[1.5px] -rotate-[22deg] bg-gold-primary/20" />
                <div className="absolute left-[78%] top-0 h-full w-[1.5px] rotate-[8deg] bg-gold-primary/15" />
              </div>
              {/* route */}
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 220 224" fill="none">
                <path d="M40 190 C 80 150, 90 120, 130 90 S 175 55, 190 35" stroke="#FCEA0D" strokeWidth="2.5" strokeLinecap="round" opacity="0.75" strokeDasharray="6 6" />
              </svg>
              {/* user dot */}
              <div className="absolute left-[24%] top-[80%]">
                <span className="absolute inset-0 -m-3 animate-ping rounded-full bg-gold-primary/30" />
                <div className="relative h-4 w-4 rounded-full border-2 border-white bg-gold-primary shadow-[0_0_14px_rgba(252,234,13,0.9)]" />
              </div>
              {/* moving driver */}
              <motion.div
                className="absolute left-[50%] top-[38%]"
                animate={reduceMotion ? undefined : { x: [0, 26, 44, 26, 0], y: [0, -14, -34, -14, 0] }}
                transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-gold-primary/40 bg-[#151515]">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                    <circle cx="5" cy="17" r="3" />
                    <circle cx="19" cy="17" r="3" />
                    <path d="M8 17h6l3-6h-3l-2-3H8l1 5" />
                  </svg>
                </div>
              </motion.div>
              {/* target */}
              <div className="absolute bottom-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/10 backdrop-blur">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
            </div>

            {/* bottom nav */}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-around border-t border-white/[0.06] bg-[#0A0A0A]/95 px-1.5 pb-2 pt-1.5 backdrop-blur">
              {[
                { label: 'Inicio', active: true, icon: <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /> },
                { label: 'Delivery', active: false, icon: <><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20" /><path d="M14 2v7a2 2 0 0 0 2 2h4M14 2v20" /></> },
                { label: 'Viajes', active: false, icon: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M8 4v6M16 4v6" /></> },
                { label: 'Mensajes', active: false, icon: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /> },
                { label: 'Mi cuenta', active: false, icon: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></> },
              ].map((tab) => (
                <div
                  key={tab.label}
                  className={`flex flex-col items-center gap-0.5 px-1 py-0.5 ${
                    tab.active ? 'text-gold-primary' : 'text-white/35'
                  }`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    {tab.icon}
                  </svg>
                  <span className="text-[7px] font-medium">{tab.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function FloatingChip({
  children,
  className,
  delay,
  reduceMotion,
}: {
  children: ReactNode;
  className?: string;
  delay: number;
  reduceMotion: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', bounce: 0.15, duration: 0.6, delay: 0.8 + delay * 0.2 }}
      className={`absolute z-20 ${className ?? ''}`}
    >
      <motion.div
        animate={reduceMotion ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay }}
        className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141414]/80 px-3 py-2 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.7)] backdrop-blur-xl"
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
