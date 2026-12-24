'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Mail,
  Search,
  Send,
} from 'lucide-react';
import { adminApi, type ClientRole } from '@/lib/adminBridge';

interface HistoryItem {
  role: 'user' | 'model';
  text: string;
  fromAdmin?: boolean;
  atMs?: number;
}

export interface WhatsAppChatSummary {
  phone: string;
  name: string;
  lastUserAtMs: number;
  humanPauseUntilMs: number;
  needsHumanSinceMs?: number;
  lastAdminAtMs?: number;
  pendingGmail: string;
  windowOpen: boolean;
  windowRemainingMs: number;
  aiPaused: boolean;
  history: HistoryItem[];
}

const QUICK_REPLIES = [
  '¡Hola! Te ayudo...',
  'Listo, Gmail agregado ✅',
  'En breve revisamos tu caso 🙌',
];

type FilterTab = 'all' | 'waiting' | 'gmail';

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Cerrada';
  const hrs = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatAgoMins(ms: number): string {
  if (!ms) return '';
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (mins < 1) return 'ahora';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function formatTime(ms?: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function isWaitingHuman(c: WhatsAppChatSummary): boolean {
  if (!c.needsHumanSinceMs) return false;
  return (c.lastAdminAtMs || 0) < c.needsHumanSinceMs;
}

/**
 * Pantallas 3 y 4: Bandeja de entrada de WhatsApp y vista de Chat — fieles al diseño glassmorphism.
 * Oculta costos de IA para el perfil MANAGER (Eric).
 */
export function WhatsAppInbox({
  role = 'ADMIN',
  initialPhone = '',
  onChatsUpdate,
  onUnauthorized,
}: {
  role?: ClientRole;
  initialPhone?: string;
  onChatsUpdate?: (chats: WhatsAppChatSummary[]) => void;
  onUnauthorized: () => void;
}) {
  const [chats, setChats] = useState<WhatsAppChatSummary[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string>(initialPhone);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [queueingGmail, setQueueingGmail] = useState(false);
  const [queuedGmailMsg, setQueuedGmailMsg] = useState('');
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const [prevInitialPhone, setPrevInitialPhone] = useState(initialPhone);
  if (initialPhone !== prevInitialPhone) {
    setPrevInitialPhone(initialPhone);
    if (initialPhone) setSelectedPhone(initialPhone);
  }

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const r = await fetch('/api/admin/whatsapp', { cache: 'no-store' });
        if (r.status === 401) {
          onUnauthorized();
          return;
        }
        const j = await r.json();
        if (j?.ok && Array.isArray(j.chats)) {
          setChats(j.chats);
          onChatsUpdate?.(j.chats);
        }
      } catch {
        if (!silent) setError('No se pudo cargar la bandeja de WhatsApp.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [onUnauthorized, onChatsUpdate],
  );

  useEffect(() => {
    let alive = true;
    const first = window.setTimeout(() => {
      if (alive) void load(false);
    }, 0);
    const id = window.setInterval(() => {
      if (alive) void load(true);
    }, 10_000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  const active = chats.find((c) => c.phone === selectedPhone) || null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [active?.phone, active?.history.length]);

  const sendMessage = async (textOverride?: string) => {
    if (!active || sending) return;
    const text = (textOverride ?? draft).trim();
    if (!text) return;
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/admin/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', phone: active.phone, text }),
      });
      if (r.status === 401) {
        onUnauthorized();
        return;
      }
      const j = await r.json();
      if (!r.ok || !j?.ok) {
        setError(j?.error || 'No se pudo enviar el mensaje.');
        return;
      }
      if (!textOverride) setDraft('');
      await load(true);
    } catch {
      setError('Error de red al enviar el mensaje.');
    } finally {
      setSending(false);
    }
  };

  const toggleAi = async () => {
    if (!active || toggling) return;
    setToggling(true);
    setError('');
    try {
      const action = active.aiPaused ? 'resume_ai' : 'pause_ai';
      const r = await fetch('/api/admin/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, phone: active.phone }),
      });
      if (r.status === 401) {
        onUnauthorized();
        return;
      }
      await load(true);
    } finally {
      setToggling(false);
    }
  };

  const addGmailToPlay = async (chat: WhatsAppChatSummary) => {
    if (!chat.pendingGmail || queueingGmail) return;
    setQueueingGmail(true);
    setQueuedGmailMsg('');
    setError('');
    try {
      const res = await adminApi.queuePlayGmail(chat.pendingGmail, chat.name, chat.phone);
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.ok) {
        setQueuedGmailMsg('Agregado a cola Play Console ✅');
        await load(true);
        window.setTimeout(() => setQueuedGmailMsg(''), 3000);
      } else {
        setError(res.error || 'No se pudo agregar el Gmail.');
      }
    } finally {
      setQueueingGmail(false);
    }
  };

  const waitingCount = chats.filter(isWaitingHuman).length;
  const filteredChats = chats.filter((c) => {
    if (filter === 'waiting' && !isWaitingHuman(c)) return false;
    if (filter === 'gmail' && !c.pendingGmail) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.pendingGmail || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // ── Pantalla 4: Vista de conversación (full-screen en móvil, se ajusta al teclado con 100dvh) ──
  if (active) {
    return (
      <div className="fixed inset-0 z-50 flex h-[100dvh] flex-col bg-[#05080B] md:static md:z-auto md:mx-auto md:h-[calc(100dvh-7.5rem)] md:w-full md:max-w-2xl md:rounded-2xl md:border md:border-[#1F2937]">
        {/* Cabecera fija del chat */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1F2937] bg-[#0B1116] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPhone('')}
              aria-label="Volver a bandeja"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#1F2937] bg-[#161E27] text-white active:bg-[#1F2937]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#FFC61A]/40 bg-[#161E27] text-xs font-extrabold text-[#FFC61A]">
              {active.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-[#F9FAFB]">{active.name}</p>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                <span className="truncate tabular-nums">+{active.phone}</span>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#22C55E]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#22C55E]">
                  <Clock className="h-2.5 w-2.5" aria-hidden />
                  {formatRemaining(active.windowRemainingMs)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void toggleAi()}
            disabled={toggling}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${
              active.aiPaused
                ? 'border-[#FFC61A]/50 bg-[#FFC61A]/15 text-[#FFC61A]'
                : 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
            }`}
          >
            {active.aiPaused ? 'IA en pausa' : 'IA activa'}
          </button>
        </header>

        {/* Lista de mensajes scrollable (se encoge limpia cuando abre el teclado) */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-3 py-3">
          {active.history.map((m, i) => {
            const isOut = m.role === 'model';
            return (
              <div key={i} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[84%] rounded-2xl border px-3.5 py-2.5 text-[13.5px] leading-snug ${
                    isOut
                      ? 'rounded-br-sm border-[#FFC61A]/30 bg-[#1C180E] text-[#F9FAFB]'
                      : 'rounded-bl-sm border-[#1F2937] bg-[#0E141B] text-[#F9FAFB]'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#9CA3AF]">
                    <span>{formatTime(m.atMs)}</span>
                    {isOut && <Check className="h-3 w-3 text-[#22C55E]" aria-hidden />}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        {/* Zona inferior fija sobre el teclado (nunca tapada por la barra de pestañas) */}
        <div className="shrink-0 border-t border-[#1F2937] bg-[#0B1116] px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2">
          {/* Tarjeta Gmail detectado → Agregar a Play Console */}
          {active.pendingGmail && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#FFC61A]/40 bg-[#0E141B] px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Mail className="h-4 w-4 shrink-0 text-[#FFC61A]" aria-hidden />
                <span className="truncate text-xs font-semibold text-white">{active.pendingGmail}</span>
              </div>
              <button
                type="button"
                onClick={() => void addGmailToPlay(active)}
                disabled={queueingGmail}
                className="shrink-0 rounded-lg bg-[#FFC61A] px-3 py-1.5 text-[11px] font-black text-[#05080B] disabled:opacity-50"
              >
                {queueingGmail ? 'Agregando…' : 'Agregar a Play Console'}
              </button>
            </div>
          )}

          {queuedGmailMsg && (
            <p className="mb-1.5 text-center text-xs font-semibold text-[#22C55E]">{queuedGmailMsg}</p>
          )}
          {error && <p className="mb-1.5 text-center text-xs font-semibold text-[#F43F5E]">{error}</p>}

          {/* Respuestas rápidas */}
          <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
            {QUICK_REPLIES.map((qr) => (
              <button
                key={qr}
                type="button"
                onClick={() => setDraft(qr)}
                className="shrink-0 rounded-full border border-[#1F2937] bg-[#0E141B] px-3 py-1 text-[11px] font-medium text-[#D1D5DB] active:bg-[#161E27]"
              >
                {qr}
              </button>
            ))}
          </div>

          {/* Campo de texto (16px para que Android/iOS no hagan zoom) + botón enviar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => {
                window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 180);
              }}
              placeholder={active.windowOpen ? 'Escribe un mensaje...' : 'Ventana de 24h cerrada'}
              disabled={!active.windowOpen || sending}
              className="h-11 min-w-0 flex-1 rounded-full border border-[#1F2937] bg-[#05080B] px-4 text-base text-[#F9FAFB] placeholder:text-[#6B7280] outline-none focus:border-[#FFC61A]/60 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!active.windowOpen || sending || !draft.trim()}
              aria-label="Enviar mensaje"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#22C55E] text-[#05080B] disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Pantalla 3: Bandeja de entrada (Lista de chats) ──
  return (
    <div className="mx-auto w-full max-w-md pb-24">
      <header className="mb-4">
        <h1 className="font-display text-2xl font-extrabold text-white">WhatsApp</h1>
        <p className="text-xs text-white/50">Bandeja de entrada</p>
      </header>

      {/* Buscador */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar chat..."
          className="h-10 w-full rounded-full border border-[#1F2937] bg-[#0E141B] pl-10 pr-4 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#FFC61A]/50"
        />
      </div>

      {/* Filtros */}
      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition ${
            filter === 'all'
              ? 'bg-[#FFC61A] text-[#05080B]'
              : 'border border-[#1F2937] bg-[#0E141B] text-white/75'
          }`}
        >
          Todos
        </button>
        <button
          type="button"
          onClick={() => setFilter('waiting')}
          className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition ${
            filter === 'waiting'
              ? 'bg-rose-500 text-white'
              : 'border border-[#1F2937] bg-[#0E141B] text-white/75'
          }`}
        >
          Esperando asesor ({waitingCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('gmail')}
          className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition ${
            filter === 'gmail'
              ? 'bg-emerald-500 text-[#05080B]'
              : 'border border-[#1F2937] bg-[#0E141B] text-white/75'
          }`}
        >
          Gmail
        </button>
      </div>

      {/* Lista de chats */}
      {loading && chats.length === 0 ? (
        <p className="py-10 text-center text-xs text-white/50">Cargando chats…</p>
      ) : filteredChats.length === 0 ? (
        <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-6 text-center text-xs text-white/50">
          No hay chats en este filtro.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredChats.map((c) => {
            const waiting = isWaitingHuman(c);
            const lastMsg = c.pendingGmail || c.history?.[c.history.length - 1]?.text || 'Sin mensajes';
            return (
              <button
                key={c.phone}
                type="button"
                onClick={() => setSelectedPhone(c.phone)}
                className={`flex w-full items-center gap-3 rounded-[22px] border p-3.5 text-left transition active:scale-[0.99] ${
                  waiting
                    ? 'border-rose-500/60 bg-rose-500/[0.08]'
                    : 'border-[#1F2937] bg-[#0E141B] hover:border-white/20'
                }`}
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.08] text-xs font-extrabold text-[#FFD84D]">
                  {c.name.slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-white">{c.name}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/35" aria-hidden />
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {waiting ? (
                      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        Esperando · {formatAgoMins(c.needsHumanSinceMs || c.lastUserAtMs)}
                      </span>
                    ) : c.pendingGmail ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        <Mail className="h-2.5 w-2.5" aria-hidden /> Gmail Play
                      </span>
                    ) : (
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-white/60">
                        {c.aiPaused ? 'IA en pausa' : 'IA activa'}
                      </span>
                    )}
                    {c.windowOpen && (
                      <span className="text-[10px] text-white/40">{formatRemaining(c.windowRemainingMs)}</span>
                    )}
                  </div>

                  <p className="mt-1 truncate text-xs text-white/60">{lastMsg}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {role === 'ADMIN' && (
        <p className="mt-4 text-center text-[10px] text-white/35">
          Vista de administrador · Costos de IA ocultos para Eric
        </p>
      )}
    </div>
  );
}
