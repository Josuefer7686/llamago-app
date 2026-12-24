'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdminDoc } from './format';

export type LiveStatus = 'connecting' | 'live' | 'error';

interface Live {
  docs: AdminDoc[];
  status: LiveStatus;
  /** Cuándo llegó el último dato */
  at: number | null;
  truncated: boolean;
  /** IDs que acaban de aparecer (para resaltarlos unos segundos) */
  fresh: Set<string>;
}

const POLL_MS = 12_000;

/**
 * Carga y actualiza cada colección en vivo usando JSON directo (`?mode=json`).
 * Reemplaza SSE/EventSource porque Firebase Hosting (Fastly) retiene streams
 * y dejaba el panel congelado en "Conectando…".
 */
export function useLiveCollection(id: string | null, onUnauthorized: () => void): Live {
  const [state, setState] = useState<Omit<Live, 'fresh'>>({
    docs: [],
    status: 'connecting',
    at: null,
    truncated: false,
  });
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string>>(new Set());
  const unauthorized = useRef(onUnauthorized);

  useEffect(() => {
    unauthorized.current = onUnauthorized;
  });

  useEffect(() => {
    if (!id) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = true;
    seen.current = new Set();

    const loadOnce = async () => {
      if (stopped || document.hidden) return;
      try {
        const res = await fetch(`/api/admin/stream?c=${encodeURIComponent(id)}&mode=json`, {
          cache: 'no-store',
        });
        if (stopped) return;
        if (res.status === 401) {
          unauthorized.current();
          return;
        }
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok || !Array.isArray(payload.docs)) {
          setState((s) => ({ ...s, status: 'error' }));
          return;
        }
        const docs: AdminDoc[] = payload.docs;
        if (!first) {
          const appeared = docs.filter((d) => !seen.current.has(d.path)).map((d) => d.path);
          if (appeared.length) {
            setFresh((prev) => new Set([...prev, ...appeared]));
            setTimeout(() => {
              setFresh((prev) => {
                const next = new Set(prev);
                appeared.forEach((p) => next.delete(p));
                return next;
              });
            }, 4000);
          }
        }
        first = false;
        seen.current = new Set(docs.map((d) => d.path));
        setState({
          docs,
          status: 'live',
          at: payload.at ?? Date.now(),
          truncated: Boolean(payload.truncated),
        });
      } catch {
        if (!stopped) setState((s) => ({ ...s, status: 'error' }));
      }
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      if (stopped || document.hidden) return;
      timer = setTimeout(async () => {
        await loadOnce();
        schedule();
      }, POLL_MS);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
      } else {
        void loadOnce().then(schedule);
      }
    };

    const initial = setTimeout(() => {
      setState({ docs: [], status: 'connecting', at: null, truncated: false });
      void loadOnce().then(schedule);
    }, 0);

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearTimeout(initial);
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [id]);

  return { ...state, fresh };
}
