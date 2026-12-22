'use client';
import { useCallback, useEffect, useState } from 'react';
type Tester = { id: string; email: string; name: string; role: string; clicks: number; createdAt: number; copied: boolean };
export function PlayAccessCard({ onUnauthorized, onOpenReport }: { onUnauthorized: () => void; onOpenReport?: () => void }) {
  const [testers, setTesters] = useState<Tester[] | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/play-access', { cache: 'no-store' });
      if (r.status === 401) { onUnauthorized(); return; }
      if (!r.ok) throw new Error();
      const data = await r.json();
      setTesters(data.testers);
    } catch { setError('No se pudieron cargar los registros.'); }
  }, [onUnauthorized]);
  // La primera lectura sincroniza el panel con los registros del servidor.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const pending = testers?.filter(t => !t.copied && t.email) || [];
  const clicked = testers?.filter(t => t.clicks > 0).length || 0;
  async function copyPending() {
    const batch = pending.slice(0, 400);
    if (!batch.length || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await navigator.clipboard.writeText([...new Set(batch.map(t => t.email))].join(', '));
    } catch {
      setError('No se pudieron copiar los correos. Revisa los permisos del navegador e inténtalo de nuevo.'); setBusy(false); return;
    }
    try {
      const res = await fetch('/api/admin/play-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testers: batch.map(({ id, email }) => ({ id, email })) }) });
      if (res.status === 401) { onUnauthorized(); return; }
      if (!res.ok) throw new Error();
      const { marked } = await res.json();
      const ids = new Set<string>(marked);
      setTesters(current => current?.map(t => ids.has(t.id) ? { ...t, copied: true } : t) ?? null);
      setMessage(marked.length === batch.length ? 'Correos copiados y retirados de pendientes. Pégalos ahora en Play Console.' : 'Correos copiados. Algunos cambiaron y siguen pendientes; actualiza la página.');
    } catch { setError('Los correos se copiaron, pero no pudimos retirarlos de pendientes. Pégalos en Play Console y vuelve a intentarlo.'); }
    finally { setBusy(false); }
  }
  return <section className="mb-8 rounded-2xl border border-white/10 bg-surface p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-extrabold">Acceso anticipado · Google Play</h2>{onOpenReport && <button onClick={onOpenReport} className="rounded-xl bg-gold-primary/15 px-3.5 py-2 text-xs font-bold text-gold-light transition-colors hover:bg-gold-primary/25">Ver informe y gráfica 14 días →</button>}</div><p className="mt-2 text-sm text-text-secondary">Copia los correos pendientes y agrégalos a la lista de verificadores en Play Console.</p>{error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}{testers === null ? <p className="mt-4 text-sm text-text-secondary">Cargando…</p> : <><p className="mt-4 text-sm"><strong className="text-gold-primary">{pending.length}</strong> pendientes · <strong className="text-gold-primary">{testers.length}</strong> registrados · <strong className="text-gold-primary">{clicked}</strong> abrieron Google Play</p><p className="mt-1 text-xs text-text-secondary">Los clics no confirman instalaciones. Al copiar, los correos salen de pendientes.</p><button disabled={!pending.length || busy} onClick={copyPending} className="mt-4 rounded-xl border border-white/20 px-4 py-2 text-sm font-bold disabled:opacity-40">{busy ? 'Copiando…' : 'Copiar correos pendientes'}</button><button disabled={busy} onClick={() => { setError(''); setMessage(''); void load(); }} className="ml-3 mt-4 rounded-xl px-3 py-2 text-sm text-text-secondary underline disabled:opacity-40">Actualizar lista</button>{message && <p role="status" className="mt-3 text-sm text-green-300">{message}</p>}<div className="mt-4 max-h-64 overflow-auto">{pending.length ? <ul className="divide-y divide-white/10">{pending.map(t => <li key={t.id} className="flex flex-wrap justify-between gap-1 py-2 text-sm"><span className="break-all">{t.email}</span><span className="text-text-secondary">{t.role === 'DRIVER' ? 'Conductor' : 'Pasajero'}</span></li>)}</ul> : <p className="text-sm text-text-secondary">No hay correos pendientes.</p>}</div></>}</section>;
}
