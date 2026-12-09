'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowDownToLine, ArrowRight, Check, MapPin, Navigation, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';

const DIRECT_APK_URL = 'https://github.com/Josuefer7686/llamago-app/releases/download/v1.0.13/LlamaGO-v1.0.13.apk';

export default function DescargarApkPage() {
  const [apkUrl, setApkUrl] = useState(DIRECT_APK_URL);
  const [version, setVersion] = useState('1.0.13');
  const [size, setSize] = useState(0);
  const [downloads, setDownloads] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/app-version?app=passenger', { cache: 'no-store' }).then(r => r.json()).then(data => {
      if (!active) return;
      if (data.apkUrl) setApkUrl(data.apkUrl);
      if (data.versionName) setVersion(data.versionName);
      if (Number(data.apkSizeMb) > 0) setSize(Number(data.apkSizeMb));
    }).catch(() => {});
    fetch('/api/apk-downloads', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(data => {
      if (active && Number.isFinite(data?.total)) setDownloads(data.total);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function download() {
    if (downloading) return;
    setDownloading(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('/api/apk-downloads', { method: 'POST', signal: controller.signal });
      if (response.ok) setDownloads(value => value === null ? null : value + 1);
    } catch { /* La descarga sigue disponible si el contador no responde. */ }
    finally { window.clearTimeout(timeout); }
    window.location.assign(apkUrl || DIRECT_APK_URL);
    setDownloading(false);
  }

  const count = downloads === null ? '1.000+' : `${new Intl.NumberFormat('es-BO').format(downloads)}+`;
  return (
    <main className="download-page h-[100dvh] overflow-y-auto overflow-x-hidden bg-[#0b0d0b] text-[#f8f8ed] [-webkit-overflow-scrolling:touch]">
      <header className="download-header mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
        <a href="#inicio" className="flex items-center gap-3" aria-label="LlamaGO, inicio">
          <Image src="/logo.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl" />
          <span className="font-display text-xl font-black tracking-tight">LlamaGO<span className="text-[#f5e914]">.</span></span>
        </a>
        <a href="#instalar" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/75 transition-colors hover:text-white">Cómo instalar <ArrowRight size={16}/></a>
      </header>

      <div id="inicio" className="mx-auto max-w-6xl px-5 sm:px-8">
        <section className="download-hero grid items-center gap-10 pb-16 pt-9 md:grid-cols-[1.05fr_.95fr] md:gap-8 md:pb-24 md:pt-16">
          <div className="hero-copy relative z-10">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#f5e914]/25 bg-[#f5e914]/[.08] px-3 py-2 text-[10px] font-bold tracking-[.08em] text-[#f5e914] sm:text-xs"><MapPin size={14}/> HECHO EN RIBERALTA PARA BOLIVIA Y EL MUNDO</div>
            <h1 className="font-display text-[clamp(3.1rem,10.8vw,5.8rem)] font-black leading-[.98] tracking-[-.065em]">Tu ciudad.<br/><span className="text-[#f5e914]">Tu viaje.</span></h1>
            <p className="mt-6 max-w-[30rem] text-[1.05rem] leading-relaxed text-[#b5b9a9] sm:text-lg">Pide un mototaxi o taxi desde tu celular. LlamaGO te conecta con tu próximo viaje en Riberalta.</p>

            <div className="mt-8 grid max-w-[32rem] grid-cols-3 gap-2 border-y border-white/10 py-4 sm:gap-5" aria-label="Ejemplo ilustrativo de actividad">
              {[['48', 'conductores en línea'], ['53', 'pasajeros conectados'], ['76', 'viajes hoy']].map(([number, label]) => <div key={label}><div className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{number}</div><div className="mt-1 text-[11px] leading-snug text-white/55 sm:text-xs">{label}</div></div>)}
            </div>
            <p className="mt-2 text-[11px] text-white/40">Cifras ilustrativas, no actividad en tiempo real.</p>

            <div className="mt-6 flex max-w-[32rem] flex-col items-start gap-3">
              <button onClick={download} disabled={downloading} className="download-button flex min-h-[62px] w-full items-center justify-between gap-4 rounded-[22px] bg-gradient-to-br from-[#fff861] via-[#f5e914] to-[#d5ca00] px-5 text-left text-[#10110a] shadow-[0_16px_45px_-16px_rgba(245,233,20,.65),inset_0_1px_0_rgba(255,255,255,.65)] transition-transform active:scale-[.98] disabled:opacity-70 sm:max-w-[26rem]">
                <span className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-[14px] bg-black/10"><ArrowDownToLine size={21}/></span><span><span className="block text-base font-extrabold">{downloading ? 'Preparando descarga…' : 'Descargar para Android'}</span><span className="block text-xs font-semibold text-black/60">Gratis · APK oficial</span></span></span>
                <span className="shrink-0 text-right"><span className="block text-sm font-black">{count}</span><span className="block text-[10px] font-semibold text-black/55">descargas*</span></span>
              </button>
              <p className="text-[11px] leading-relaxed text-white/40">*Base inicial de 1.000 más descargas iniciadas desde esta página.</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/55"><span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} className="text-[#f5e914]"/> Descarga oficial</span><span>Android 8 o superior</span><span>v{version}{size > 0 ? ` · ${size} MB` : ''}</span></div>
            </div>
            <div className="mt-7 inline-flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[.035] py-3 pl-4 pr-5 text-left" aria-label="Próximamente en Google Play">
              <span className="grid h-11 w-[116px] place-items-center rounded-xl bg-white px-2.5"><Image src="/google-play-logo.svg" alt="Google Play" width={100} height={20} unoptimized className="h-auto w-full" /></span>
              <span className="text-xs font-semibold leading-snug text-white/70">Muy pronto<br/><span className="text-white/40">en la tienda</span></span>
            </div>
          </div>
          <div className="phone-scene relative mx-auto w-full max-w-[380px]" aria-label="Vista ilustrativa de la aplicación LlamaGO">
            <div className="absolute inset-8 rounded-full bg-[#e8df25]/10 blur-3xl" />
            <div className="phone-frame relative mx-auto w-[248px] overflow-hidden rounded-[38px] border-[7px] border-[#292c26] bg-[#151915] p-2 shadow-2xl sm:w-[280px]">
              <div className="phone-map relative h-[410px] overflow-hidden rounded-[27px] sm:h-[465px]">
                <div className="absolute left-4 right-4 top-4 flex items-center justify-between"><span className="rounded-xl bg-[#f5e914] px-3 py-2 font-display text-xs font-black text-black">LlamaGO</span><span className="rounded-full bg-black/70 px-2 py-1 text-[10px] text-white/80">Riberalta</span></div>
                <div className="map-road road-one"/><div className="map-road road-two"/><div className="map-road road-three"/><div className="map-road road-four"/>
                <div className="absolute left-[48%] top-[42%] grid h-11 w-11 place-items-center rounded-full border-[3px] border-[#f5e914] bg-[#161a13] text-[#f5e914] shadow-[0_0_25px_#f5e91455]"><Navigation size={18} fill="currentColor"/></div>
                <div className="absolute bottom-3 left-3 right-3 rounded-[20px] border border-white/10 bg-[#111410] p-4 shadow-xl"><div className="text-[10px] font-medium text-white/50">¿A dónde vamos?</div><div className="mt-2 flex items-center gap-2 rounded-xl bg-white/[.07] px-3 py-3 text-xs text-white/75"><span className="h-2 w-2 rounded-full bg-[#f5e914]"/> Elige tu destino</div><div className="mt-3 flex justify-between text-[10px] text-white/50"><span>Mototaxi</span><span>Taxi auto</span><span>Delivery</span></div></div>
              </div>
            </div>
            <div className="absolute -left-1 top-24 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#20241d] px-3 py-3 shadow-xl sm:-left-4"><span className="grid h-8 w-8 place-items-center rounded-full bg-[#f5e914] text-black"><Check size={16}/></span><span className="text-xs font-bold">Listo para viajar</span></div>
            <div className="absolute -right-1 bottom-20 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#20241d] px-3 py-3 text-xs font-bold shadow-xl sm:-right-3"><Sparkles size={16} className="text-[#f5e914]"/> A un toque</div>
          </div>
        </section>
        <section id="instalar" className="scroll-mt-5 border-t border-white/10 py-16 sm:py-20">
          <div className="grid gap-8 md:grid-cols-2 md:gap-16"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#f5e914]">FÁCIL DE EMPEZAR</p><h2 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">Instálala en<br/>pocos pasos.</h2><p className="mt-4 max-w-sm leading-relaxed text-white/55">Tu cuenta y tus viajes te esperan. Solo necesitas tu teléfono Android.</p></div>
            <div className="divide-y divide-white/10">{[['01','Descarga el APK','Toca el botón y espera a que termine la descarga.'],['02','Abre el archivo','Búscalo en tus notificaciones o en Descargas.'],['03','Permite e instala','Si Android lo solicita, permite la instalación desde tu navegador.'],['04','Entra a LlamaGO','Abre la aplicación e inicia sesión con tu cuenta.']].map(([n,title,description]) => <div key={n} className="flex gap-5 py-5 first:pt-0"><span className="font-display text-sm font-bold text-[#f5e914]">{n}</span><div><h3 className="font-bold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-white/50">{description}</p></div></div>)}</div>
          </div>
        </section>
        <section className="mb-12 flex flex-col items-start justify-between gap-6 rounded-[28px] bg-[#eae81c] p-7 text-[#16170d] sm:flex-row sm:items-center sm:p-10"><div><p className="text-xs font-bold uppercase tracking-[.15em] opacity-60">LISTO CUANDO TÚ ESTÉS</p><h2 className="mt-2 font-display text-3xl font-black tracking-tight sm:text-4xl">Nos vemos en el camino.</h2></div><button onClick={download} disabled={downloading} className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[#11140e] px-6 font-bold text-white transition-transform active:scale-[.98] disabled:opacity-70 sm:w-auto">Descargar APK <ArrowDown size={18}/></button></section>
        <footer className="flex flex-col gap-3 border-t border-white/10 pb-10 pt-8 text-sm text-white/50 sm:flex-row sm:justify-between"><span className="font-display font-bold text-white">LlamaGO<span className="text-[#f5e914]">.</span> <span className="font-sans font-normal text-white/45">Pide, viaja y disfruta.</span></span><span className="inline-flex items-center gap-2"><Smartphone size={15}/> ¿iPhone? Entra desde Safari y agrega la web a inicio.</span></footer>
      </div>
    </main>
  );
}
