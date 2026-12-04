'use client';

import { auth } from '@/lib/firebase';
import { useAppStore } from '@/store/useAppStore';
import { APP_VERSION } from '@/lib/appVersion';

/**
 * Registro automático de fallos: va anotando lo último que hizo la persona (toques, pantallas, llamadas
 * a la red que fallaron) y cuando la app se rompe lo manda solo al panel /admin → Errores.
 * NUNCA guarda lo que se escribe en los campos ni contraseñas: solo el nombre del botón tocado.
 */

type Crumb = { t: number; k: 'tap' | 'net' | 'tab' | 'log'; m: string };
const MAX_CRUMBS = 30;
const crumbs: Crumb[] = [];
let installed = false;
let sentThisSession = 0;
const recent = new Map<string, number>();

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function add(k: Crumb['k'], m: string) {
  crumbs.push({ t: Date.now(), k, m: clip(m, 120) });
  if (crumbs.length > MAX_CRUMBS) crumbs.shift();
}

function label(el: Element | null): string {
  const b = el?.closest('button,a,[role="button"],[role="tab"],label');
  if (!b) return '';
  const tag = b.tagName.toLowerCase();
  if (b.querySelector('input,textarea')) return `${tag} (campo)`;
  return `${tag}: ${clip(b.getAttribute('aria-label') || b.textContent, 50) || 'sin texto'}`;
}

export async function reportError(err: unknown, source: string, extra?: string) {
  try {
    const e = err as { message?: string; stack?: string; name?: string } | null;
    const message = clip(e?.message ?? err, 400) || 'Error sin mensaje';
    if (/ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:/i.test(message + (e?.stack || ''))) return;
    const stack = String(e?.stack || '').slice(0, 3500);
    const sig = message + stack.slice(0, 200);
    const last = recent.get(sig) || 0;
    if (Date.now() - last < 60_000 || sentThisSession >= 8) return;
    recent.set(sig, Date.now());
    sentThisSession++;

    const st = useAppStore.getState();
    const token = await auth.currentUser?.getIdToken().catch(() => undefined);
    await fetch('/api/errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      keepalive: true,
      body: JSON.stringify({
        message, stack, source, extra: clip(extra, 600), name: clip(e?.name, 60),
        path: location.pathname, version: APP_VERSION,
        ua: navigator.userAgent.slice(0, 200), online: navigator.onLine,
        screen: `${window.innerWidth}x${window.innerHeight}`,
        standalone: window.matchMedia?.('(display-mode: standalone)').matches ?? false,
        ctx: { role: st.role, tab: st.activeTab, driverState: st.driverState, passengerState: st.passengerState, region: st.regionId },
        crumbs,
      }),
    });
  } catch { /* el registro nunca debe romper la app */ }
}

/** Se llama una vez al abrir la app. */
export function installErrorReporter() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (ev) => {
    if (!(ev instanceof ErrorEvent) || (!ev.error && !ev.message)) return; // errores de imágenes/archivos: no
    void reportError(ev.error ?? ev.message, 'error');
  });
  window.addEventListener('unhandledrejection', (ev) => void reportError(ev.reason, 'promesa'));
  document.addEventListener('click', (ev) => { const l = label(ev.target as Element); if (l) add('tap', l); }, { capture: true, passive: true });

  // llamadas de red que fallan (solo ruta y resultado; nunca el contenido)
  const orig = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const url = typeof args[0] === 'string' ? args[0] : args[0] instanceof Request ? args[0].url : String(args[0]);
    const path = url.startsWith('/') ? url.split('?')[0] : '';
    try {
      const r = await orig(...args);
      if (path && !r.ok) add('net', `${path} → ${r.status}`);
      return r;
    } catch (e) {
      if (path) add('net', `${path} → sin red`);
      throw e;
    }
  };

  // cambios de pestaña de la app
  let tab = useAppStore.getState().activeTab;
  useAppStore.subscribe((s) => { if (s.activeTab !== tab) { tab = s.activeTab; add('tab', `pestaña ${tab}`); } });
  add('log', 'app abierta');
}
