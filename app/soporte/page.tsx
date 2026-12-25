'use client';

import { useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  Mail,
  MessageCircle,
  Plus,
  Store,
} from 'lucide-react';
import '../descargar-apk/landing.css';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=bo.llamago.app';
const SUPPORT_WA = '59173996252';
const SUPPORT_WA_URL = `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(
  'Hola LlamaGO, necesito ayuda de soporte.'
)}`;
const SUPPORT_EMAIL = 'jefar612@gmail.com';

const SNOWFLAKES = [
  { left: '8%', size: 4, dur: '13s', delay: '0s', drift: '20px', op: 0.5 },
  { left: '22%', size: 5, dur: '11.5s', delay: '-4s', drift: '-18px', op: 0.48, gold: true },
  { left: '38%', size: 3, dur: '15s', delay: '-2s', drift: '22px', op: 0.42 },
  { left: '54%', size: 5, dur: '12.5s', delay: '-7s', drift: '-20px', op: 0.52 },
  { left: '70%', size: 4, dur: '14.5s', delay: '-3s', drift: '18px', op: 0.46, gold: true },
  { left: '85%', size: 5, dur: '12s', delay: '-6s', drift: '-24px', op: 0.5 },
];

const SUPPORT_FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'No encuentro la app en Google Play o no se actualiza',
    a: 'Entra directo desde el enlace oficial de Play Store (play.google.com/store/apps/details?id=bo.llamago.app). Si ya la tienes instalada y no abre, desinstálala y vuelve a instalarla desde Play Store.',
  },
  {
    q: '¿Cómo uso LlamaGO si tengo iPhone?',
    a: 'Entra desde Safari a llamago-bo.web.app. Puedes agregarla a tu pantalla de inicio y usar viajes, delivery y mandados sin descargar nada.',
  },
  {
    q: '¿Qué hago si tuve un problema con un viaje, conductor o delivery?',
    a: 'Escríbenos al WhatsApp oficial (+591 73996252) indicando tu nombre, fecha y detalle del problema. Nuestro equipo lo revisa y te responde lo antes posible.',
  },
  {
    q: 'Quiero ser conductor de LlamaGO',
    a: 'Instala la app desde Google Play, elige “Soy conductor” al crear tu cuenta y sube tus documentos. Cuando revisemos tus datos te avisaremos.',
  },
  {
    q: '¿Cómo registro mi restaurante o tienda?',
    a: 'Ingresa desde tu celular o computadora a llamago-bo.web.app/restaurante y completa el registro. No necesitas instalar ninguna app aparte.',
  },
  {
    q: '¿Cómo recargo saldo en mi billetera de conductor?',
    a: 'Dentro de la app entra a tu Billetera, escanea el QR oficial de recarga y sube tu comprobante. La aprobación se realiza tras verificar el pago.',
  },
];

export default function SoportePage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <main className="landing">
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

      <div className="landing-header-outer">
        <header className="landing-header">
          <Link href="/descargar-apk" aria-label="LlamaGO, descargas" className="landing-brand">
            <span className="landing-brand-badge">
              <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
            </span>
          </Link>

          <div className="landing-header-right">
            <Link href="/descargar-apk" className="landing-pill-support">
              <ArrowLeft size={15} aria-hidden />
              <span>Descargas</span>
            </Link>
            <a
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-pill-cta"
            >
              Google Play <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </header>
      </div>

      <section className="landing-wrap support-hero">
        <div className="landing-availability">
          <span className="landing-dot-live" />
          Centro de ayuda · LlamaGO
        </div>
        <h1>
          ¿Necesitas ayuda?
          <br />
          <em>Aquí estamos.</em>
        </h1>
        <p>
          Elige cómo prefieres comunicarte con nosotros o revisa las respuestas rápidas a las
          preguntas más comunes.
        </p>
      </section>

      <section className="landing-wrap">
        <div className="support-grid">
          <a
            href={SUPPORT_WA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="support-channel"
          >
            <span className="support-channel-icon green">
              <MessageCircle size={24} aria-hidden />
            </span>
            <h3>WhatsApp oficial</h3>
            <p>
              Respuesta rápida 24/7 con nuestro asistente y atención humana si tu caso lo
              necesita.
            </p>
            <span className="support-channel-link green">
              +591 73996252 <ArrowUpRight size={15} aria-hidden />
            </span>
          </a>

          <a href={`mailto:${SUPPORT_EMAIL}`} className="support-channel">
            <span className="support-channel-icon">
              <Mail size={24} aria-hidden />
            </span>
            <h3>Correo electrónico</h3>
            <p>
              Ideal para reclamos formales, verificación de documentos o consultas de alianzas.
            </p>
            <span className="support-channel-link">
              {SUPPORT_EMAIL} <ArrowUpRight size={15} aria-hidden />
            </span>
          </a>

          <a href="/restaurante" className="support-channel">
            <span className="support-channel-icon">
              <Store size={24} aria-hidden />
            </span>
            <h3>Portal de negocios</h3>
            <p>
              ¿Tienes un restaurante o tienda? Registra tu local y administra tus pedidos desde
              aquí.
            </p>
            <span className="support-channel-link">
              Ir al portal <ArrowUpRight size={15} aria-hidden />
            </span>
          </a>
        </div>
      </section>

      <section className="landing-section landing-wrap" style={{ paddingTop: 24 }}>
        <div className="landing-section-head">
          <div>
            <span className="landing-label">RESPUESTAS RÁPIDAS</span>
            <h2>
              Preguntas
              <br />
              <em>frecuentes.</em>
            </h2>
          </div>
          <p>Si tu duda no aparece aquí, escríbenos directo por WhatsApp y la resolvemos.</p>
        </div>

        <div className="faq-list">
          {SUPPORT_FAQS.map((item, idx) => {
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

      <footer className="landing-footer landing-wrap">
        <span className="landing-footer-brand">
          <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
        </span>
        <span>Hecho en Riberalta para toda Bolivia.</span>
        <div className="landing-footer-links">
          <Link href="/descargar-apk">
            Descargas <ArrowUpRight size={14} aria-hidden />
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
