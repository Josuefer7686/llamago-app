'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, MessageCircle, UserX } from 'lucide-react';

interface Item { id: string; name: string; phone: string; createdAtMs: number }

const KEY = 'llamago-admin-wa-contacted';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold';

const firstName = (n: string) => {
  const w = n.trim().split(/\s+/)[0] || '';
  return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : '';
};

/** Mensaje predefinido; el panel solo abre WhatsApp con el texto listo, tú lo envías. */
export const waMessage = (name: string) =>
  `Hola ${firstName(name)} 👋, te escribimos de LlamaGO 🚖. Vimos que te registraste como conductor pero todavía no terminaste la verificación.\n\n` +
  `¿Te quedaste en algún paso o te dio algún problema? Cuéntanos y te ayudamos. Para continuar, abre la app, entra a tu cuenta y sigue donde te quedaste (carnet por los dos lados, foto de tu vehículo y la prueba de rostro).\n\n` +
  `Cuando la envíes, la revisamos rápido. ¡Gracias!`;

const waLink = (phone: string, name: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(waMessage(name))}` : '';
};

const ago = (ms: number, now: number) => {
  if (!ms) return 'fecha desconocida';
  const h = Math.floor((now - ms) / 3_600_000);
  if (h < 1) return 'hace menos de 1 hora';
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
};

export const UNFINISHED_PUSH_TITLE = 'Completa tu registro en LlamaGO';
export const UNFINISHED_PUSH_BODY =
  'Completa tu registro ahora y empieza a ganar dinero. ¡Tus primeros 5 viajes son sin comisión!';

export function UnfinishedDrivers({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [pushBusy, setPushBusy] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [done, setDone] = useState<Record<string, number>>({});

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lee lo guardado en este navegador al abrir
    try { setDone(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* sin almacenamiento */ }
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/unfinished-drivers', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setItems(j.items); setTotal(j.totalDrivers); setNow(Date.now()); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { void load(); }, [load]);

  const mark = (id: string) => {
    // eslint-disable-next-line react-hooks/purity -- se ejecuta al tocar el botón, no al dibujar
    const t = Date.now();
    const next = { ...done, [id]: t };
    setNow(t);
    setDone(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ok */ }
  };

  const sendPushReminder = async (target: 'all' | string) => {
    setPushBusy(target);
    setNotice('');
    setErr('');
    try {
      const payload = target === 'all'
        ? { audience: 'unfinished_drivers', title: UNFINISHED_PUSH_TITLE, body: UNFINISHED_PUSH_BODY }
        : { audience: 'user', userId: target, title: UNFINISHED_PUSH_TITLE, body: UNFINISHED_PUSH_BODY };
      const r = await fetch('/api/admin/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'No se pudo enviar.');
      setNotice(
        j.sent > 0
          ? `Notificación enviada a la app (${j.sent} dispositivo${j.sent === 1 ? '' : 's'}).`
          : 'El usuario aún no abrió la app nueva con notificaciones activas.',
      );
    } catch (e: any) {
      setErr(e?.message || 'Error enviando notificación.');
    } finally {
      setPushBusy(null);
    }
  };

  return (
    <div className="min-w-0 max-w-4xl">
      <header className="mb-5">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold"><UserX className="h-6 w-6 text-gold-primary" /> Sin terminar verificación</h1>
        <p className="mt-1 text-[15px] text-text-secondary">
          Se registraron como conductor pero nunca enviaron su solicitud, por eso no salen en «Verificación de conductores». Puedes enviarles una notificación directo a la app o escribirles por WhatsApp.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {items ? <p className="text-sm text-text-secondary"><b className="text-white">{items.length}</b> de {total} conductores registrados no terminaron.</p> : <span />}
          {items && items.length > 0 && (
            <button
              type="button"
              disabled={pushBusy !== null}
              onClick={() => void sendPushReminder('all')}
              className={`${btn} bg-gold-primary text-background disabled:opacity-50`}
            >
              <BellRing className="h-4 w-4" aria-hidden />
              {pushBusy === 'all' ? 'Enviando…' : 'Notificar a todos en la app'}
            </button>
          )}
        </div>
      </header>

      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">{notice}</p>}
      {err && <p role="status" className="mb-4 rounded-xl border border-rose-400/30 px-4 py-2.5 text-sm text-rose-300">Error: {err}</p>}
      {!items && !err && <p className="text-text-secondary">Cargando…</p>}
      {items?.length === 0 && <p className="rounded-xl border border-emerald-400/30 px-4 py-3 text-emerald-300">Todos los conductores registrados ya enviaron su verificación ✓</p>}

      <ul className="space-y-3">
        {items?.map((i) => {
          const link = waLink(i.phone, i.name);
          const sentAt = done[i.id];
          return (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface p-4">
              <div className="min-w-0">
                <p className="break-words font-bold">{i.name}</p>
                <p className="text-sm tabular-nums text-text-secondary">{i.phone || 'Sin teléfono'} · se registró {ago(i.createdAtMs, now)}</p>
                {sentAt && <p className="mt-1 text-xs text-emerald-300">Ya abriste el mensaje {ago(sentAt, now)}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pushBusy !== null}
                  onClick={() => void sendPushReminder(i.id)}
                  className={`${btn} border border-gold-primary/40 bg-gold-primary/15 text-gold-primary disabled:opacity-50`}
                >
                  <BellRing className="h-4 w-4" aria-hidden />
                  {pushBusy === i.id ? 'Enviando…' : 'Enviar notificación'}
                </button>
                {link ? (
                  <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => mark(i.id)}
                    className={`${btn} shrink-0 bg-emerald-500 text-background`}>
                    <MessageCircle className="h-4 w-4" aria-hidden /> {sentAt ? 'WhatsApp otra vez' : 'Enviar WhatsApp'}
                  </a>
                ) : <span className="text-sm text-rose-300">Sin teléfono válido</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
