'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

const DIRECT_APK_URL =
  'https://github.com/Josuefer7686/llamago-app/releases/download/v1.0.13/LlamaGO-v1.0.13.apk';
const FALLBACK_APK_URL =
  'https://github.com/Josuefer7686/llamago-app/releases/tag/v1.0.13';

export default function DescargarApkPage() {
  const [apkUrl, setApkUrl] = useState<string>(DIRECT_APK_URL);
  const [apkSizeMb, setApkSizeMb] = useState<number>(0);
  const [versionName, setVersionName] = useState<string>('v1.0.13');
  const [loading, setLoading] = useState(true);
  const installRef = useRef<HTMLDivElement | null>(null);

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
    installRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-background text-white">
      {/* Background: grid + golden streaks */}
      <div className="pointer-events-none absolute inset-0 -z-0">
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(252,234,13,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(252,234,13,0.08) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div
          className="absolute -top-40 -right-20 h-[520px] w-[520px] rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, #FCEA0D 0%, transparent 60%)' }}
        />
        <div
          className="absolute top-1/3 right-1/4 h-[360px] w-[360px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #FFF25C 0%, transparent 60%)' }}
        />
        <div
          className="absolute -bottom-40 left-1/4 h-[480px] w-[480px] rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #FCEA0D 0%, transparent 60%)' }}
        />
        {/* curved streaks */}
        <svg
          className="absolute inset-0 h-full w-full opacity-30"
          viewBox="0 0 1200 800"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M900 0 Q 1100 200 950 420 T 1080 800"
            stroke="#FCEA0D"
            strokeWidth="2"
            fill="none"
            opacity="0.6"
          />
          <path
            d="M700 0 Q 900 180 760 380 T 880 800"
            stroke="#FFF25C"
            strokeWidth="1.2"
            fill="none"
            opacity="0.4"
          />
          <path
            d="M1050 100 Q 1200 320 1080 520"
            stroke="#FCEA0D"
            strokeWidth="1.5"
            fill="none"
            opacity="0.5"
          />
        </svg>
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-10 lg:px-8 lg:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          {/* Left column */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
            className="flex flex-col items-start gap-6"
          >
            {/* Logo badge */}
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.05, duration: 0.5, type: 'spring', stiffness: 180 }}
              className="inline-flex items-center gap-3 rounded-2xl bg-gold-primary px-4 py-3 shadow-[0_0_40px_rgba(252,234,13,0.45)]"
            >
              <img
                src="/logo.png"
                alt="LlamaGO"
                className="h-12 w-12 rounded-xl object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <div className="flex flex-col leading-tight">
                <span className="font-display text-xl font-black tracking-tight text-black">
                  LLAMAGO
                </span>
                <span className="text-[10px] font-bold tracking-wider text-black/80">
                  PIDE, VIAJA Y DISFRUTA.
                </span>
              </div>
            </motion.div>

            {/* Android badge */}
            <div className="inline-flex items-center gap-2 rounded-full border border-gold-primary/30 bg-white/5 px-3 py-1.5 backdrop-blur">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#FCEA0D" aria-hidden="true">
                <path d="M17.523 15.342a.75.75 0 0 1 0 1.06 6.5 6.5 0 0 1-9.046 0 .75.75 0 1 1 1.06-1.06 5 5 0 0 0 6.926 0 .75.75 0 0 1 1.06 0zM12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 1.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM9.5 8.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm5 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2z" />
              </svg>
              <span className="text-sm font-medium text-white">Solo para Android</span>
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.05] sm:text-5xl lg:text-6xl">
              Descarga la app
              <br />
              <span className="text-gold-primary">de LlamaGO</span>
            </h1>

            <p className="max-w-md text-base leading-relaxed text-text-secondary sm:text-lg">
              Instala la app en tu celular y recibe una experiencia más rápida, estable y
              cómoda.
            </p>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={handleDownload}
                disabled={loading}
                className="inline-flex h-14 items-center justify-center gap-3 rounded-full bg-gold-primary px-7 text-base font-bold text-black shadow-[0_10px_40px_-8px_rgba(252,234,13,0.6)] transition disabled:opacity-60"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                {loading ? 'Preparando descarga…' : 'Descargar APK'}
              </motion.button>

              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={scrollToInstall}
                className="inline-flex h-14 items-center justify-center gap-3 rounded-full border border-white/15 bg-white/5 px-7 text-base font-semibold text-white backdrop-blur transition hover:bg-white/10"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
                Guía de instalación
              </motion.button>
            </div>

            <div className="text-xs text-text-secondary">
              {versionName && <p>Versión {versionName}</p>}
              {apkSizeMb > 0 && <p>Tamaño aproximado: {apkSizeMb} MB</p>}
              <p className="mt-1 text-text-secondary/70">
                Archivo oficial desde nuestro repositorio en GitHub.
              </p>
            </div>
          </motion.div>

          {/* Right column: phone mockup */}
          <motion.div
            initial={{ opacity: 0, y: 40, rotate: 2 }}
            animate={{ opacity: 1, y: 0, rotate: 3 }}
            transition={{ delay: 0.15, duration: 0.7, ease: 'easeOut' }}
            className="flex justify-center lg:justify-end"
          >
            <PhoneMockup />
          </motion.div>
        </div>

        {/* Feature cards */}
        <div className="mt-16 grid gap-4 sm:grid-cols-3">
          <FeatureCard
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            }
            title="Notificaciones"
            subtitle="al instante"
          />
          <FeatureCard
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            }
            title="Mejor"
            subtitle="rendimiento"
          />
          <FeatureCard
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
            }
            title="Acceso"
            subtitle="rápido"
          />
        </div>

        {/* Install guide */}
        <div ref={installRef} className="mt-16 scroll-mt-8">
          <div className="rounded-3xl border border-white/8 bg-white/[0.03] p-6 backdrop-blur sm:p-8">
            <h2 className="font-display text-2xl font-bold">Cómo instalar</h2>
            <ol className="mt-4 space-y-3 text-sm text-text-secondary">
              <li className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-primary text-xs font-bold text-black">
                  1
                </span>
                <span>Toca &quot;Descargar APK&quot; y espera a que termine la descarga.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-primary text-xs font-bold text-black">
                  2
                </span>
                <span>Abre el archivo descargado desde tus notificaciones o la carpeta Descargas.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-primary text-xs font-bold text-black">
                  3
                </span>
                <span>Si tu teléfono lo pide, activa &quot;Permitir de esta fuente&quot; para instalar.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-primary text-xs font-bold text-black">
                  4
                </span>
                <span>Abre LlamaGO e inicia sesión con tu cuenta.</span>
              </li>
            </ol>
            <p className="mt-5 text-xs text-text-secondary/80">
              Tu cuenta, saldo y viajes se mantienen. Esta descarga es segura y proviene de
              nuestro repositorio oficial en GitHub.
            </p>
            {apkUrl && apkUrl !== DIRECT_APK_URL && (
              <a
                href={FALLBACK_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-xs text-gold-primary underline-offset-2 hover:underline"
              >
                Ver todos los releases en GitHub
              </a>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-16 flex flex-col items-center gap-3 text-center">
          <p className="inline-flex items-center gap-2 text-xs text-text-secondary">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/20 text-[10px]">
              i
            </span>
            Al continuar, descargarás la versión para Android.
          </p>
          <p className="text-sm">
            <span className="font-bold text-gold-primary">LlamaGO</span>
            <span className="text-white/60"> · Pide, viaja y disfruta.</span>
          </p>
          <p className="text-[11px] text-text-secondary/60">
            ¿Usas iPhone? Entra a llamago.vercel.app desde Safari y agrega LlamaGO a tu
            pantalla de inicio.
          </p>
        </div>
      </div>
    </main>
  );
}

function FeatureCard({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="flex flex-col items-center gap-4 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-6 text-center backdrop-blur"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-primary text-black shadow-[0_0_24px_rgba(252,234,13,0.35)]">
        {icon}
      </div>
      <div className="leading-tight">
        <p className="font-display text-base font-bold">{title}</p>
        <p className="text-sm text-text-secondary">{subtitle}</p>
      </div>
    </motion.div>
  );
}

function PhoneMockup() {
  return (
    <div className="relative">
      {/* glow behind phone */}
      <div className="absolute -inset-6 rounded-[60px] bg-gold-primary/20 blur-3xl" />
      <div className="relative h-[560px] w-[270px] rounded-[44px] border-[3px] border-white/10 bg-black p-2 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
        {/* notch */}
        <div className="absolute left-1/2 top-2 z-20 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />
        <div className="relative h-full w-full overflow-hidden rounded-[36px] bg-[#0C0C0C]">
          {/* status bar */}
          <div className="flex items-center justify-between px-5 pt-3 text-[11px] font-semibold text-white">
            <span>20:41</span>
            <div className="flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                <path d="M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3a4.24 4.24 0 0 0-6 0zm-4-4l2 2a7.07 7.07 0 0 1 10 0l2-2C15.14 9.14 8.87 9.14 5 13z" />
              </svg>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                <rect x="2" y="7" width="18" height="10" rx="2" />
                <rect x="20" y="10" width="2" height="4" />
              </svg>
            </div>
          </div>

          {/* app header */}
          <div className="flex items-center justify-between px-4 pt-2">
            <div className="flex items-center gap-2">
              <img
                src="/logo.png"
                alt=""
                className="h-6 w-6 rounded-md object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <span className="font-display text-xs font-black text-gold-primary">LLAMAGO</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                  <rect x="3" y="6" width="18" height="13" rx="2" />
                  <path d="M3 10h18M8 6V4M16 6V4" />
                </svg>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
            </div>
          </div>

          {/* search bar */}
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-2xl bg-white/5 px-3 py-2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2.5">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span className="flex-1 text-xs text-white/60">¿A dónde quieres ir?</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold-primary">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.5">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
            </div>
          </div>

          {/* promo banner */}
          <div className="mx-4 mt-3 flex items-center gap-3 rounded-2xl border border-gold-primary/30 bg-white/5 px-3 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-primary/20">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
                <path d="M7 2v20M14 2v7a2 2 0 0 0 2 2h4" />
                <path d="M14 2v20" />
              </svg>
            </div>
            <div className="flex-1 leading-tight">
              <p className="text-[11px] font-semibold text-white">¿Hambre? Pide delivery</p>
              <p className="text-[9px] text-white/50">Restaurantes de Riberalta, a tu puerta</p>
            </div>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2.5">
              <path d="M9 18l6-6-6-6" />
            </svg>
          </div>

          {/* map area */}
          <div className="relative mx-4 mt-3 h-[230px] overflow-hidden rounded-2xl bg-[#111920]">
            {/* roads */}
            <div className="absolute inset-0 opacity-40">
              <div className="absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 rotate-[-12deg] bg-gold-primary/40" />
              <div className="absolute left-0 top-1/3 h-[2px] w-full rotate-[8deg] bg-gold-primary/30" />
              <div className="absolute left-1/2 top-0 h-full w-[2px] -translate-x-1/2 rotate-[15deg] bg-gold-primary/30" />
              <div className="absolute left-1/3 top-0 h-full w-[1.5px] rotate-[-20deg] bg-gold-primary/20" />
            </div>
            {/* pulsing marker */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <span className="absolute inset-0 -m-4 animate-ping rounded-full bg-gold-primary/40" />
              <div className="relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-gold-primary shadow-[0_0_16px_rgba(252,234,13,0.8)]">
                <div className="h-1.5 w-1.5 rounded-full bg-black" />
              </div>
            </div>
            {/* target icon */}
            <div className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 backdrop-blur">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FCEA0D" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </div>
          </div>

          {/* bottom nav */}
          <div className="absolute bottom-0 left-0 right-0 flex items-center justify-around border-t border-white/8 bg-[#0C0C0C]/95 px-2 py-2 backdrop-blur">
            {[
              { label: 'Inicio', active: true, icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
              ) },
              { label: 'Delivery', active: false, icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M14 2v7a2 2 0 0 0 2 2h4M14 2v20" />
                </svg>
              ) },
              { label: 'Viajes', active: false, icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M3 10h18M8 4v6M16 4v6" />
                </svg>
              ) },
              { label: 'Mensajes', active: false, icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              ) },
              { label: 'Mi cuenta', active: false, icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              ) },
            ].map((tab) => (
              <div
                key={tab.label}
                className={`flex flex-col items-center gap-0.5 px-1.5 py-1 ${
                  tab.active ? 'text-gold-primary' : 'text-white/40'
                }`}
              >
                {tab.icon}
                <span className="text-[8px] font-medium">{tab.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
