'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Check,
  ChevronLeft,
  MessageCircle,
  Plus,
  ShieldCheck,
  Store,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { auth, isFirebaseConfigured } from '@/lib/firebase';
import './negocios-landing.css';

const SUPPORT_WA = '59173996252';
const SUPPORT_WA_URL = `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(
  'Hola LlamaGO, necesito ayuda para registrar mi restaurante o tienda.'
)}`;

type Step = 'home' | 'google' | 'ready';

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: '¿Por qué me piden mi correo de Gmail en Android?',
    a: 'La app LlamaGO Restaurantes está en acceso anticipado en Google Play. Solo necesitamos tu correo de Gmail para habilitarte la descarga oficial. No te pedimos contraseñas, códigos ni datos bancarios.',
  },
  {
    q: '¿Qué pasa si tengo iPhone o quiero usarlo en la computadora?',
    a: 'En iPhone y computadora no necesitas descargar nada: toca “Abrir versión web” y usa LlamaGO Negocios directo desde el navegador, con notificaciones y opción de agregarla a tu pantalla de inicio.',
  },
  {
    q: '¿Qué tipo de negocios pueden registrarse?',
    a: 'Restaurantes, pollerías, hamburgueserías, pastelerías, farmacias, tiendas de barrio y emprendimientos pequeños. Subes tus fotos, precios y horarios en minutos.',
  },
  {
    q: '¿Quién entrega los pedidos a mis clientes?',
    a: 'Nuestros repartidores de LlamaGO recogen el pedido en tu local y lo entregan en la puerta del cliente. Tú solo te preocupas de preparar un gran producto.',
  },
];

function GooglePlayIcon() {
  return (
    <svg className="biz-play-icon" viewBox="0 0 28 32" fill="none" aria-hidden="true">
      <path d="M13.54 15.28.12 29.34a3.64 3.64 0 0 0 5.33 2.16l15.1-8.6-7.01-7.62Z" fill="#ea4335" />
      <path d="m27.11 12.89-6.53-3.74-7.35 6.45 7.38 7.28 6.48-3.7a3.55 3.55 0 0 0 0-6.29Z" fill="#fbbc04" />
      <path d="M.12 2.66a3.46 3.46 0 0 0-.12.92v24.84c0 .31.04.62.12.92L14 15.64.12 2.66Z" fill="#4285f4" />
      <path d="m13.64 16 6.94-6.85L5.5.51A3.72 3.72 0 0 0 3.63 0 3.64 3.64 0 0 0 .12 2.65L13.64 16Z" fill="#34a853" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg className="biz-apple-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.18 0-.36-.02-.53-.06-.01-.18-.04-.56-.04-.95 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export default function DescargarRestaurantesPage() {
  const [step, setStep] = useState<Step>('home');
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (step !== 'home') return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.biz-reveal'));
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
  }, [step]);

  function buildWaUrl(email: string | null | undefined) {
    const mail = email || 'sin correo';
    const text = `Hola, quiero descargar la app LlamaGO Restaurantes desde Google Play para registrar mi negocio. Mi correo de Google es: ${mail}`;
    return `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(text)}`;
  }

  async function login() {
    setBusy(true);
    setError('');
    try {
      if (!isFirebaseConfigured()) {
        throw new Error('Google no disponible');
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      setUser(credential.user);
      setStep('ready');
      window.open(buildWaUrl(credential.user.email), '_blank', 'noopener,noreferrer');
    } catch {
      setError('No pudimos iniciar sesión con Google. Intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="biz">
      {/* Header flotante */}
      <div className="biz-header-outer">
        <header className="biz-header">
          <a
            href="/descargar-restaurantes"
            onClick={(e) => {
              e.preventDefault();
              setStep('home');
            }}
            className="biz-brand"
            aria-label="LlamaGO Restaurantes, inicio"
          >
            <span className="biz-brand-icon">
              <img src="/logo.png" alt="" />
            </span>
            <span className="biz-brand-text">
              <strong>LlamaGO</strong>
              <small>Restaurantes</small>
            </span>
          </a>

          {step === 'home' && (
            <nav className="biz-nav" aria-label="Navegación principal">
              <a href="#beneficios">Beneficios</a>
              <a href="#como-funciona">Cómo empezar</a>
              <a href="#faq">Preguntas</a>
            </nav>
          )}

          <div className="biz-header-right">
            <Link href="/soporte" className="biz-pill-ghost">
              Soporte
            </Link>
            <button type="button" className="biz-pill-cta" onClick={() => setStep('google')}>
              Empezar <ArrowUpRight size={15} aria-hidden />
            </button>
          </div>
        </header>
      </div>

      {step === 'home' ? (
        <>
          {/* Hero */}
          <section className="biz-hero biz-wrap">
            <div className="biz-hero-copy">
              <span className="biz-kicker">LlamaGO para negocios y emprendimientos</span>
              <h1>
                Haz que miles
                <br />
                te pidan desde
                <br />
                <em>LlamaGO.</em>
              </h1>
              <p>
                Publica tu restaurante, tienda o emprendimiento pequeño y genera ingresos cada
                día. Tus clientes ven tus productos, pagan fácil y nuestros repartidores los
                llevan directo a su puerta.
              </p>

              <div className="biz-hero-actions">
                <button type="button" className="biz-primary" onClick={() => setStep('google')}>
                  <span className="biz-primary-left">
                    <GooglePlayIcon />
                    <span className="biz-primary-copy">
                      <small>Acceso Android en</small>
                      <span>Google Play</span>
                    </span>
                  </span>
                  <span className="biz-arrow-circle" aria-hidden="true">
                    <ArrowRight size={19} />
                  </span>
                </button>

                <a
                  href={SUPPORT_WA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="biz-help-btn"
                >
                  <MessageCircle size={19} aria-hidden />
                  <span className="biz-help-copy">
                    <small>¿Necesitas ayuda?</small>
                    <span>Aquí soporte</span>
                  </span>
                </a>
              </div>

              <div className="biz-alt-row">
                <a href="/restaurante" className="biz-apple-pill">
                  <AppleIcon />
                  <span>
                    <small>¿Usas iPhone o compu?</small>
                    <strong>Abrir versión web</strong>
                  </span>
                  <ArrowUpRight size={14} aria-hidden />
                </a>
              </div>
            </div>

            {/* Vista visual elegante del negocio */}
            <div className="biz-showcase" aria-hidden="true">
              <div className="biz-glow" />
              <div className="biz-board">
                <div className="biz-board-top">
                  <div className="biz-board-title">
                    <span>
                      <Store size={19} />
                    </span>
                    <div>
                      <strong>Tu Negocio</strong>
                      <small>Pedidos en tiempo real</small>
                    </div>
                  </div>
                  <div className="biz-board-tag">Abierto</div>
                </div>

                <div className="biz-stat-row">
                  <div className="biz-stat-box">
                    <small>Ventas de hoy</small>
                    <strong>Bs 840</strong>
                  </div>
                  <div className="biz-stat-box">
                    <small>Pedidos listos</small>
                    <strong>28</strong>
                  </div>
                </div>

                <div className="biz-order-card">
                  <img src="/christmas/icon-delivery-navidad.png" alt="" />
                  <div>
                    <strong>Nuevo pedido #142</strong>
                    <small>Pago confirmado · Repartidor en camino</small>
                  </div>
                  <span className="biz-order-price">Bs 52</span>
                </div>

                <div className="biz-order-card" style={{ background: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.1)' }}>
                  <img src="/christmas/icon-mandados-navidad.png" alt="" />
                  <div>
                    <strong>Nuevo pedido #143</strong>
                    <small>Combo familiar · Retiro en 12 min</small>
                  </div>
                  <span className="biz-order-price">Bs 75</span>
                </div>
              </div>
            </div>
          </section>

          {/* Beneficios */}
          <section className="biz-section biz-wrap" id="beneficios">
            <div className="biz-section-head biz-reveal">
              <div>
                <span className="biz-kicker">Más ventas, menos enredo</span>
                <h2>
                  Pensada para
                  <br />
                  <em>hacerte crecer.</em>
                </h2>
              </div>
              <p>
                No importa si tienes un restaurante grande o un emprendimiento desde casa:
                todos pueden mostrar sus productos y vender todos los días.
              </p>
            </div>

            <div className="biz-grid-3">
              <article className="biz-card biz-reveal biz-delay-1">
                <div className="biz-card-icon">
                  <TrendingUp size={23} aria-hidden />
                </div>
                <h3>Más clientes y ventas</h3>
                <p>
                  Miles de usuarios ven tu menú con fotos reales y se convencen de pedir tus
                  productos con un solo toque.
                </p>
              </article>
              <article className="biz-card biz-reveal biz-delay-2">
                <div className="biz-card-icon">
                  <BellRing size={23} aria-hidden />
                </div>
                <h3>Avisos en vivo</h3>
                <p>
                  Recibe notificaciones al instante cuando entra un pedido nuevo y controla tus
                  horarios fácilmente.
                </p>
              </article>
              <article className="biz-card biz-reveal biz-delay-3">
                <div className="biz-card-icon">
                  <Truck size={23} aria-hidden />
                </div>
                <h3>Delivery resuelto</h3>
                <p>
                  Pedidos prepagados por QR. Nuestros repartidores recogen y entregan sin que
                  tengas que buscar motos.
                </p>
              </article>
            </div>
          </section>

          {/* Pasos */}
          <section className="biz-section biz-wrap" id="como-funciona">
            <div className="biz-section-head biz-reveal">
              <div>
                <span className="biz-kicker">Así de simple</span>
                <h2>
                  Activa tu app en
                  <br />
                  <em>3 pasos.</em>
                </h2>
              </div>
              <p>
                Mientras terminamos la publicación abierta de LlamaGO Restaurantes en Google
                Play, te habilitamos el acceso al toque por WhatsApp.
              </p>
            </div>

            <div className="biz-grid-3">
              <article className="biz-card biz-reveal biz-delay-1">
                <span className="biz-step-num">01</span>
                <h3>Entra con Google</h3>
                <p>Toca “Google Play” y selecciona tu correo Gmail de dueño o encargado.</p>
              </article>
              <article className="biz-card biz-reveal biz-delay-2">
                <span className="biz-step-num">02</span>
                <h3>Envía el mensaje</h3>
                <p>
                  Se abre nuestro WhatsApp oficial (+591 73996252) con tu correo ya listo para
                  habilitarte.
                </p>
              </article>
              <article className="biz-card biz-reveal biz-delay-3">
                <span className="biz-step-num">03</span>
                <h3>Descarga y vende</h3>
                <p>
                  Instalas LlamaGO Restaurantes desde Play Store, subes tus productos y
                  empiezas a recibir pedidos.
                </p>
              </article>
            </div>
          </section>

          {/* Preguntas frecuentes */}
          <section className="biz-section biz-wrap" id="faq">
            <div className="biz-section-head biz-reveal">
              <div>
                <span className="biz-kicker">Preguntas frecuentes</span>
                <h2>
                  ¿Dudas?
                  <br />
                  <em>Te respondemos.</em>
                </h2>
              </div>
              <p>Todo lo que necesitas saber para empezar a vender con LlamaGO.</p>
            </div>

            <div className="biz-faq-list biz-reveal">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`biz-faq-item${isOpen ? ' open' : ''}`}>
                    <button
                      type="button"
                      className="biz-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <span className="biz-faq-plus" aria-hidden="true">
                        <Plus size={16} />
                      </span>
                    </button>
                    <div className="biz-faq-panel">
                      <div className="biz-faq-panel-inner">
                        <p>{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Cierre */}
          <section className="biz-close">
            <div className="biz-wrap biz-reveal">
              <span className="biz-kicker">Impulsa tu negocio hoy</span>
              <h2>
                ¿Listo para recibir
                <br />
                <em>más pedidos?</em>
              </h2>
              <p>
                Únete a LlamaGO Restaurantes y llega a miles de personas listas para comprar tus
                productos.
              </p>
              <div className="biz-close-actions">
                <button type="button" className="biz-primary" onClick={() => setStep('google')}>
                  <span className="biz-primary-left">
                    <GooglePlayIcon />
                    <span className="biz-primary-copy">
                      <small>Solicitar acceso en</small>
                      <span>Google Play</span>
                    </span>
                  </span>
                  <span className="biz-arrow-circle" aria-hidden="true">
                    <ArrowRight size={19} />
                  </span>
                </button>
                <a
                  href={SUPPORT_WA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="biz-help-btn"
                >
                  <MessageCircle size={19} aria-hidden />
                  <span className="biz-help-copy">
                    <small>¿Necesitas ayuda?</small>
                    <span>Hablar con soporte</span>
                  </span>
                </a>
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="biz-flow biz-wrap" key={step}>
          <div className="biz-flow-card">
            <button
              type="button"
              className="biz-back"
              onClick={() => {
                setError('');
                setStep(step === 'ready' ? 'google' : 'home');
              }}
            >
              <ChevronLeft size={18} aria-hidden /> Volver
            </button>

            {step === 'google' && (
              <>
                <div className="biz-flow-icon">
                  <Store size={25} aria-hidden />
                </div>
                <span className="biz-kicker">Acceso Play Store · Paso único</span>
                <h1>
                  Registra tu
                  <br />
                  <em>negocio.</em>
                </h1>
                <p className="biz-flow-copy">
                  Inicia sesión con Google para enviarnos tu correo de Gmail por WhatsApp
                  (+591 73996252) y habilitarte la descarga oficial de{' '}
                  <strong>LlamaGO Restaurantes</strong> en Google Play.
                </p>

                <div className="biz-notice">
                  <ShieldCheck size={22} aria-hidden />
                  <div>
                    <strong>Tranquilo, cero riesgo</strong>
                    <p>
                      Solo necesitamos tu dirección de Gmail para darte acceso en Play Store.
                      No pedimos contraseñas, códigos ni datos bancarios.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={login}
                  className="biz-google-btn"
                >
                  <img src="/play-preview/google.png" alt="" />
                  {busy ? 'Conectando…' : 'Continuar con Google'}
                  <ArrowRight size={18} aria-hidden />
                </button>

                <p className="biz-footnote">
                  Al continuar aceptas nuestra <a href="/privacidad">política de privacidad</a>.
                  ¿Usas iPhone? <a href="/restaurante">Entra directo a la web</a>.
                </p>
              </>
            )}

            {step === 'ready' && (
              <>
                <div className="biz-flow-icon">
                  <Check size={26} aria-hidden />
                </div>
                <span className="biz-kicker">Solicitud lista</span>
                <h1>
                  Un paso
                  <br />
                  <em>más.</em>
                </h1>
                <p className="biz-flow-copy">
                  Envía el mensaje a nuestro WhatsApp oficial (<strong>+591 73996252</strong>)
                  con tu correo <strong>{user?.email}</strong> para habilitarte la descarga de{' '}
                  <strong>LlamaGO Restaurantes</strong> en Play Store.
                </p>

                <div className="biz-notice">
                  <ShieldCheck size={22} aria-hidden />
                  <div>
                    <strong>¿Qué pasa después?</strong>
                    <p>
                      Apenas agreguemos tu correo en Google Play Console, te avisamos por
                      WhatsApp con el enlace directo para instalar la app y subir tu negocio.
                    </p>
                  </div>
                </div>

                <a
                  href={buildWaUrl(user?.email)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="biz-primary"
                  style={{ width: '100%' }}
                >
                  <span className="biz-primary-left">
                    <MessageCircle size={22} aria-hidden />
                    <span className="biz-primary-copy">
                      <small>WhatsApp oficial</small>
                      <span>Enviar mi correo</span>
                    </span>
                  </span>
                  <span className="biz-arrow-circle" aria-hidden="true">
                    <ArrowRight size={19} />
                  </span>
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth);
                    setUser(null);
                    setStep('google');
                  }}
                  className="biz-other-account"
                >
                  Usar otro correo de Google
                </button>
              </>
            )}

            {error && (
              <p role="alert" className="biz-error">
                {error}
              </p>
            )}
          </div>

          <div className="biz-flow-aside" aria-hidden="true">
            <span>LLAMAGO RESTAURANTES</span>
            <strong>
              Tu tienda,
              <br />
              <em>en toda tu ciudad.</em>
            </strong>
            <div className="biz-aside-line" />
            <p>Publica tus productos, recibe pedidos en vivo y crece con LlamaGO.</p>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="biz-footer biz-wrap">
        <span>LlamaGO Restaurantes · Hecho en Riberalta para toda Bolivia.</span>
        <div className="biz-footer-links">
          <Link href="/soporte">
            Soporte <ArrowUpRight size={14} aria-hidden />
          </Link>
          <a href="/descargar-apk">
            App de viajes <ArrowUpRight size={14} aria-hidden />
          </a>
          <a href="/privacidad">
            Privacidad <ArrowUpRight size={14} aria-hidden />
          </a>
          <span>© LlamaGO</span>
        </div>
      </footer>
    </main>
  );
}
