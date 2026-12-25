'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  HelpCircle,
  MessageCircle,
  Plus,
  Sparkles,
} from 'lucide-react';
import './landing.css';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=bo.llamago.app';
const SUPPORT_WA = '59173996252';
const SUPPORT_WA_URL = `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(
  'Hola LlamaGO, necesito ayuda con la app.'
)}`;

const SNOWFLAKES: Array<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  op: number;
  gold?: boolean;
}> = [
  { left: '4%', size: 5, dur: '11s', delay: '0s', drift: '26px', op: 0.65 },
  { left: '10%', size: 3, dur: '14s', delay: '-3s', drift: '-22px', op: 0.45 },
  { left: '15%', size: 6, dur: '12.5s', delay: '-6s', drift: '30px', op: 0.72 },
  { left: '21%', size: 4, dur: '16s', delay: '-1s', drift: '-18px', op: 0.5, gold: true },
  { left: '27%', size: 5, dur: '10.8s', delay: '-8s', drift: '24px', op: 0.62 },
  { left: '34%', size: 3, dur: '15s', delay: '-4s', drift: '-24px', op: 0.48 },
  { left: '40%', size: 7, dur: '13s', delay: '-9s', drift: '20px', op: 0.58 },
  { left: '46%', size: 4, dur: '11.5s', delay: '-2s', drift: '-28px', op: 0.64 },
  { left: '52%', size: 5, dur: '14.5s', delay: '-5s', drift: '22px', op: 0.55, gold: true },
  { left: '58%', size: 3, dur: '12s', delay: '-10s', drift: '-16px', op: 0.5 },
  { left: '64%', size: 6, dur: '13.5s', delay: '-3.5s', drift: '28px', op: 0.68 },
  { left: '70%', size: 4, dur: '15.5s', delay: '-7s', drift: '-24px', op: 0.46 },
  { left: '76%', size: 5, dur: '11s', delay: '-1.5s', drift: '24px', op: 0.64 },
  { left: '82%', size: 3, dur: '14s', delay: '-11s', drift: '-20px', op: 0.5, gold: true },
  { left: '88%', size: 6, dur: '12.5s', delay: '-4.5s', drift: '18px', op: 0.7 },
  { left: '94%', size: 4, dur: '16.5s', delay: '-6.5s', drift: '-26px', op: 0.54 },
  { left: '18%', size: 4, dur: '17s', delay: '-12s', drift: '16px', op: 0.42 },
  { left: '60%', size: 5, dur: '15.8s', delay: '-9.4s', drift: '24px', op: 0.45 },
];

const BULB_COLORS = ['c-gold', 'c-red', 'c-green', 'c-ice'];

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: '¿Cómo descargo LlamaGO en Android?',
    a: 'Toca el botón amarillo “Descargar en Google Play”. Se abrirá la ficha oficial de LlamaGO en Play Store para que la instales gratis en segundos.',
  },
  {
    q: '¿Qué pasa si tengo un iPhone?',
    a: 'Puedes usar LlamaGO desde el navegador entrando a llamago-bo.web.app. No necesitas descargar nada: inicia sesión y pide tu viaje, delivery o mandado al instante.',
  },
  {
    q: '¿Qué servicios incluye LlamaGO?',
    a: 'Mototaxi, taxi en auto, motocar, delivery de comida y tiendas 100% prepago por QR, y mandados punto a punto con seguimiento GPS en tiempo real.',
  },
  {
    q: '¿Cómo puedo trabajar como conductor o registrar mi negocio?',
    a: 'Para conducir, instala la app desde Google Play y elige “Soy conductor”. Si tienes un restaurante o tienda, regístralo directo en llamago-bo.web.app/restaurante.',
  },
  {
    q: '¿Necesito ayuda con un viaje o la app, dónde escribo?',
    a: 'Visita nuestra página de Soporte o escríbenos directo por WhatsApp al +591 73996252. Nuestro asistente responde al instante y te conectamos con una persona si hace falta.',
  },
];

function SantaHatSvg() {
  return (
    <svg className="snow-btn-hat" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M14 40C16 20 30 10 47 16C42 22 41 29 44 40H14Z"
        fill="#dc3232"
        stroke="#a81d1d"
        strokeWidth="1.5"
      />
      <path
        d="M44 15C50 18 55 26 53 33"
        stroke="#dc3232"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <circle cx="53" cy="34" r="6.5" fill="#f7fbff" />
      <rect x="10" y="37" width="38" height="11" rx="5.5" fill="#f7fbff" />
      <path d="M16 40H42" stroke="#dce8f5" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SnowCapSvg() {
  return (
    <svg
      className="snow-btn-cap"
      viewBox="0 0 260 28"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 16C12 4 28 12 42 7C58 2 76 13 94 8C114 2 132 14 152 8C170 2 188 12 208 7C226 3 246 8 258 16C252 21 240 16 228 20C214 25 198 15 182 19C164 23 148 16 130 20C112 24 92 15 74 19C56 23 38 15 22 19C12 21 5 19 2 16Z"
        fill="url(#snowCapGrad)"
      />
      <defs>
        <linearGradient id="snowCapGrad" x1="130" y1="0" x2="130" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#e6f1fb" />
          <stop offset="100%" stopColor="#cfe2f5" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function PlayStoreButton({
  title = 'Google Play',
  subtitle = 'Disponible en',
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className="snow-btn-wrap">
      <SantaHatSvg />
      <div className="snow-btn-flakes" aria-hidden="true">
        <span className="snow-btn-flake" style={{ left: '18%', animationDelay: '0s' }} />
        <span className="snow-btn-flake" style={{ left: '42%', animationDelay: '0.9s' }} />
        <span className="snow-btn-flake" style={{ left: '66%', animationDelay: '1.6s' }} />
        <span className="snow-btn-flake" style={{ left: '84%', animationDelay: '0.4s' }} />
      </div>
      <SnowCapSvg />
      <a
        href={PLAY_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="landing-primary"
      >
        <span className="landing-primary-left">
          <img
            src="/google-play-logo.svg"
            alt=""
            className="landing-primary-play"
          />
          <span className="landing-primary-text">
            <small>{subtitle}</small>
            <span>{title}</span>
          </span>
        </span>
        <span className="landing-button-arrow" aria-hidden="true">
          <ArrowRight size={20} />
        </span>
      </a>
    </div>
  );
}

export default function DownloadPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Scroll-reveal ligero con IntersectionObserver (cero setState en scroll)
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal'));
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14 },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <main className="landing">
      {/* Nieve GPU-only */}
      <div className="snow-layer" aria-hidden="true">
        {SNOWFLAKES.map((f, idx) => (
          <span
            key={idx}
            className={f.gold ? 'snowflake is-gold' : 'snowflake'}
            style={
              {
                left: f.left,
                width: f.size,
                height: f.size,
                animationDuration: f.dur,
                animationDelay: f.delay,
                '--sf-drift': f.drift,
                '--sf-op': f.op,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* Guirnalda sutil de luces */}
      <div className="xmas-lights" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, i) => (
          <span
            key={i}
            className={`xmas-bulb ${BULB_COLORS[i % BULB_COLORS.length]}`}
            style={{ animationDelay: `${(i % 5) * 0.45}s` }}
          />
        ))}
      </div>

      {/* Header flotante */}
      <div className="landing-header-outer">
        <header className="landing-header">
          <Link href="/descargar-apk" aria-label="LlamaGO, inicio" className="landing-brand">
            <span className="landing-brand-badge">
              <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
            </span>
          </Link>

          <nav className="landing-nav" aria-label="Navegación principal">
            <a href="#servicios">Servicios</a>
            <a href="#soporte">Soporte</a>
            <a href="#faq">Preguntas</a>
          </nav>

          <div className="landing-header-right">
            <Link href="/soporte" className="landing-pill-support">
              <HelpCircle size={15} aria-hidden />
              <span>Soporte</span>
            </Link>
            <a
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-pill-cta"
            >
              Descargar <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </header>
      </div>

      {/* Hero */}
      <section className="landing-hero landing-wrap">
        <div className="landing-hero-copy">
          <div className="landing-availability">
            <span className="landing-dot-live" />
            Ya en Google Play · Edición Navidad
          </div>

          <h1>
            Tu ciudad.
            <br />
            Tu ritmo.
            <br />
            <em>Tu LlamaGO.</em>
          </h1>

          <p>
            Mototaxi, taxi en auto, delivery y mandados en una sola app rápida y segura.
            Instálala directo desde Google Play y muévete esta Navidad sin complicaciones.
          </p>

          <div className="landing-hero-actions">
            <PlayStoreButton subtitle="Descargar gratis en" title="Google Play" />
            <Link href="/soporte" className="help-btn">
              <MessageCircle size={19} aria-hidden />
              <span className="help-btn-text">
                <small>¿Necesitas ayuda?</small>
                <span>Ir a soporte</span>
              </span>
            </Link>
          </div>

          <div className="landing-meta-links">
            <span>
              ¿Usas iPhone?{' '}
              <a href="https://llamago-bo.web.app">Abrir LlamaGO Web</a>
            </span>
            <span>·</span>
            <span>
              ¿Tienes negocio?{' '}
              <a href="https://llamago-bo.web.app/restaurante">Registrarlo</a>
            </span>
          </div>
        </div>

        <div className="landing-showcase" aria-label="Vista previa de la aplicación LlamaGO">
          <div className="landing-glow-gold" aria-hidden="true" />
          <div className="landing-glow-frost" aria-hidden="true" />
          <div className="landing-orbit" aria-hidden="true" />
          <div className="landing-orbit orbit-two" aria-hidden="true" />

          <div className="landing-phone">
            <div className="landing-phone-island" aria-hidden="true" />
            <img
              src="/play-preview/inicio.png"
              alt="Pantalla de inicio real de la aplicación LlamaGO"
            />
          </div>

          <div className="landing-floating landing-floating-top">
            <img src="/christmas/icon-taxi-navidad.png" alt="" />
            <span>
              <small>Mototaxi y auto</small>
              <strong>Tarifas claras</strong>
            </span>
          </div>

          <div className="landing-floating landing-floating-mid">
            <img src="/christmas/icon-delivery-navidad.png" alt="" />
            <span>
              <small>Comida y tiendas</small>
              <strong>Delivery por QR</strong>
            </span>
          </div>

          <div className="landing-floating landing-floating-bottom">
            <img src="/christmas/icon-mandados-navidad.png" alt="" />
            <span>
              <small>Compras y encargos</small>
              <strong>Mandados en vivo</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Marquee */}
      <section className="landing-marquee" aria-label="Servicios de LlamaGO">
        <div>
          <span>MOTOTAXI</span>
          <b>✦</b>
          <span>TAXI AUTO</span>
          <b>✦</b>
          <span>DELIVERY QR</span>
          <b>✦</b>
          <span>MANDADOS</span>
          <b>✦</b>
          <span>BOLIVIA</span>
          <b>✦</b>
          <span>FELICES FIESTAS</span>
          <b>✦</b>
          <span>MOTOTAXI</span>
          <b>✦</b>
          <span>TAXI AUTO</span>
          <b>✦</b>
          <span>DELIVERY QR</span>
          <b>✦</b>
          <span>MANDADOS</span>
          <b>✦</b>
          <span>BOLIVIA</span>
          <b>✦</b>
          <span>FELICES FIESTAS</span>
          <b>✦</b>
        </div>
      </section>

      {/* Servicios */}
      <section className="landing-section landing-wrap" id="servicios">
        <div className="landing-section-head reveal">
          <div>
            <span className="landing-label">
              <Sparkles size={13} aria-hidden /> TODO EN UNA APP
            </span>
            <h2>
              Pide, viaja y
              <br />
              <em>disfruta.</em>
            </h2>
          </div>
          <p>
            Hecha para ser simple, rápida y segura desde el primer toque. Sin pasos enredados
            ni sorpresas en el precio.
          </p>
        </div>

        <div className="landing-services-grid">
          <article className="service-card reveal reveal-delay-1">
            <img src="/christmas/icon-taxi-navidad.png" alt="Taxi y mototaxi" />
            <h3>Mototaxi y Taxi Auto</h3>
            <p>
              Pide en segundos con tarifa clara por distancia y sigue a tu conductor por GPS en
              tiempo real.
            </p>
          </article>
          <article className="service-card reveal reveal-delay-2">
            <img src="/christmas/icon-delivery-navidad.png" alt="Delivery de comida y tiendas" />
            <h3>Delivery 100% prepago</h3>
            <p>
              Comida y tiendas locales a tu puerta. Pagas por QR y el repartidor entrega tu
              pedido sin cobros extra.
            </p>
          </article>
          <article className="service-card reveal reveal-delay-3">
            <img src="/christmas/icon-mandados-navidad.png" alt="Mandados rápidos" />
            <h3>Mandados al instante</h3>
            <p>
              ¿Necesitas algo de la farmacia o llevar un paquete? Marca ambos puntos en el mapa
              y nosotros lo llevamos.
            </p>
          </article>
        </div>
      </section>

      {/* Bloque Soporte */}
      <section className="landing-wrap" id="soporte">
        <div className="support-card reveal">
          <div className="support-card-left">
            <div className="support-icon">
              <MessageCircle size={24} aria-hidden />
            </div>
            <div>
              <h3>¿Necesitas ayuda? Aquí tienes soporte</h3>
              <p>
                Si tienes dudas con tu viaje, tu cuenta o la instalación, visita nuestro centro
                de soporte o escríbenos directo al WhatsApp oficial{' '}
                <strong>+591 73996252</strong>.
              </p>
            </div>
          </div>
          <div className="support-cta-group">
            <a
              href={SUPPORT_WA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="support-cta"
            >
              <MessageCircle size={18} aria-hidden />
              Escribir por WhatsApp
            </a>
            <Link href="/soporte" className="support-cta-outline">
              Ver soporte
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* Preguntas frecuentes */}
      <section className="landing-section landing-wrap" id="faq">
        <div className="landing-section-head reveal">
          <div>
            <span className="landing-label">PREGUNTAS FRECUENTES</span>
            <h2>
              ¿Dudas?
              <br />
              <em>Te respondemos.</em>
            </h2>
          </div>
          <p>Todo lo que necesitas saber para empezar a usar LlamaGO hoy mismo.</p>
        </div>

        <div className="faq-list reveal">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className={`faq-item${isOpen ? ' open' : ''}`}>
                <button
                  type="button"
                  className="faq-trigger"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <span className="faq-plus" aria-hidden="true">
                    <Plus size={16} />
                  </span>
                </button>
                <div className="faq-panel">
                  <div className="faq-panel-inner">
                    <p>{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cierre */}
      <section className="landing-close">
        <div className="landing-wrap reveal">
          <span className="landing-label">BOLIVIA SE MUEVE CONTIGO</span>
          <h2>
            ¿Listo para
            <br />
            <em>empezar?</em>
          </h2>
          <p>
            Descarga LlamaGO directo desde Google Play y vive una forma más rápida, clara y
            segura de moverte.
          </p>
          <div className="landing-close-actions">
            <PlayStoreButton subtitle="Instalar gratis desde" title="Google Play" />
            <Link href="/soporte" className="help-btn">
              <MessageCircle size={19} aria-hidden />
              <span className="help-btn-text">
                <small>¿Necesitas ayuda?</small>
                <span>Aquí soporte</span>
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer landing-wrap">
        <span className="landing-footer-brand">
          <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
        </span>
        <span>Hecho en Riberalta para toda Bolivia.</span>
        <div className="landing-footer-links">
          <Link href="/soporte">
            Soporte <ArrowUpRight size={14} aria-hidden />
          </Link>
          <a href="/privacidad">
            Privacidad <ArrowUpRight size={14} aria-hidden />
          </a>
          <a href="/eliminar-cuenta">
            Eliminar cuenta <ArrowUpRight size={14} aria-hidden />
          </a>
          <span>© LlamaGO</span>
        </div>
      </footer>
    </main>
  );
}
