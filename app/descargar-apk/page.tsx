'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

const FALLBACK_APK_URL =
  'https://github.com/Josuefer7686/llamago-app/releases/latest';
const FALLBACK_APK_NAME = 'LlamaGO-Pasajero';

export default function DescargarApkPage() {
  const [apkUrl, setApkUrl] = useState<string>(FALLBACK_APK_URL);
  const [apkSizeMb, setApkSizeMb] = useState<number>(0);
  const [versionName, setVersionName] = useState<string>('');
  const [loading, setLoading] = useState(true);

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
        /* keep fallback */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDownload = () => {
    window.location.href = apkUrl;
  };

  return (
    <main className="min-h-screen w-full bg-background text-white flex flex-col items-center justify-center px-6 py-10 overflow-auto">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="w-full max-w-[420px] flex flex-col items-center text-center gap-6"
      >
        {/* Logo */}
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.5, type: 'spring', stiffness: 180 }}
          className="relative"
        >
          <div className="w-24 h-24 rounded-[28px] bg-surface border border-border-custom flex items-center justify-center shadow-2xl">
            <span className="text-5xl">🦙</span>
          </div>
          <div className="absolute -inset-2 rounded-[32px] bg-gold-primary/20 blur-2xl -z-10" />
        </motion.div>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold leading-tight">
            La experiencia subió de nivel
          </h1>
          <p className="text-text-secondary text-[17px] leading-relaxed">
            LlamaGO ahora es una app nativa para Android. Más rápida, más fluida y con
            todo lo que ya conoces, pero mejor.
          </p>
        </div>

        {/* Play Store badge placeholder */}
        <div className="w-full rounded-2xl border border-border-custom bg-surface/60 px-5 py-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-surface-2 flex items-center justify-center text-2xl">
            ▶
          </div>
          <div className="text-left flex-1">
            <p className="text-sm font-semibold text-white">Próximamente en Play Store</p>
            <p className="text-xs text-text-secondary">
              Estamos finalizando la publicación. Mientras tanto, descarga el APK aquí.
            </p>
          </div>
        </div>

        {/* Download button */}
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleDownload}
          disabled={loading}
          className="w-full h-14 rounded-2xl bg-gold-primary text-black font-bold text-[17px] flex items-center justify-center gap-3 shadow-lg disabled:opacity-60"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          {loading ? 'Preparando descarga…' : 'Descargar APK'}
        </motion.button>

        <div className="text-xs text-text-secondary space-y-1">
          {versionName && <p>Versión {versionName}</p>}
          {apkSizeMb > 0 && <p>Tamaño aproximado: {apkSizeMb} MB</p>}
          <p>Archivo: {FALLBACK_APK_NAME}.apk</p>
        </div>

        {/* Install instructions */}
        <div className="w-full text-left rounded-2xl border border-border-custom bg-surface/40 px-5 py-4 space-y-3">
          <p className="text-sm font-semibold text-white">Cómo instalar</p>
          <ol className="text-xs text-text-secondary space-y-2 list-decimal list-inside">
            <li>Toca &quot;Descargar APK&quot; y espera a que termine la descarga.</li>
            <li>Abre el archivo descargado desde tus notificaciones o la carpeta Descargas.</li>
            <li>Si tu teléfono lo pide, activa &quot;Permitir de esta fuente&quot; para instalar.</li>
            <li>Abre LlamaGO e inicia sesión con tu cuenta.</li>
          </ol>
          <p className="text-[11px] text-text-secondary/80">
            Tu cuenta, saldo y viajes se mantienen. Esta descarga es segura y proviene de
            nuestro repositorio oficial en GitHub.
          </p>
        </div>

        <p className="text-[11px] text-text-secondary/60">
          ¿Usas iPhone? Esta página no aplica para ti: entra a llamago.vercel.app desde
          Safari y agrega LlamaGO a tu pantalla de inicio.
        </p>
      </motion.div>
    </main>
  );
}