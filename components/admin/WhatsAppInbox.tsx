'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';

interface AiUsageBucket {
  requests: number;
  zeroTokenReplies: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
}

interface AiUsageLog {
  id: string;
  atMs: number;
  phone: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  preview: string;
}

interface AiStats {
  model: string;
  dayKey: string;
  pricingLabel: string;
  today: AiUsageBucket;
  total: AiUsageBucket;
  recent: AiUsageLog[];
}

function fmtUsd(usd: number): string {
  if (!usd) return '$0.0000';
  if (usd < 0.01) return `$${usd.toFixed(5)}`;
  return `$${usd.toFixed(4)}`;
}

interface HistoryItem {
  role: 'user' | 'model';
  text: string;
  fromAdmin?: boolean;
  atMs?: number;
}

interface ChatSummary {
  phone: string;
  name: string;
  lastUserAtMs: number;
  humanPauseUntilMs: number;
  pendingGmail: string;
  windowOpen: boolean;
  windowRemainingMs: number;
  aiPaused: boolean;
  history: HistoryItem[];
}

const QUICK_REPLIES = [
  '¡Hola! Soy parte del equipo de LlamaGO, ¿en qué te ayudo? 😊',
  '¡Listo! Ya agregué tu Gmail a la prueba cerrada de Play Store ✅',
  'En un momento revisamos tu caso y te avisamos por aquí 🙌',
  'Puedes pedir taxi, delivery o mandados directo en https://llamago-bo.web.app',
];

function formatAgo(ms: number): string {
  if (!ms) return '';
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Cerrada';
  const hrs = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatTime(ms?: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function WhatsAppInbox({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState('');
  const [copiedGmail, setCopiedGmail] = useState('');
  const [aiStats, setAiStats] = useState<AiStats | null>(null);
  const [showAiLogs, setShowAiLogs] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (silent = false) => {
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
        if (j.aiStats) setAiStats(j.aiStats);
        setSelectedPhone((prev) => {
          if (prev && j.chats.some((c: ChatSummary) => c.phone === prev)) return prev;
          return prev || '';
        });
      }
    } catch {
      if (!silent) setError('No se pudo cargar la bandeja de WhatsApp.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    let alive = true;
    (async () => {
      await load(false);
    })();
    const id = window.setInterval(() => {
      if (alive) void load(true);
    }, 10_000);
    return () => {
      alive = false;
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

  const copyGmail = async (gmail: string) => {
    try {
      await navigator.clipboard.writeText(gmail);
      setCopiedGmail(gmail);
      window.setTimeout(() => setCopiedGmail(''), 2000);
    } catch {
      // ignora
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <MessageCircle className="h-6 w-6 text-emerald-400" />
            WhatsApp en vivo
          </h1>
          <p className="mt-0.5 text-sm text-white/60">
            Responde directo desde <span className="font-semibold text-gold-light">+591 73996252</span> · Gratis dentro de las 24 h del último mensaje del cliente.
          </p>
        </div>
        <button
          onClick={() => void load(false)}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-white/90 transition hover:bg-white/[0.08]"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {aiStats && (
        <div className="rounded-2xl border border-white/10 bg-[#0B1116] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white/75">
              <Sparkles className="h-4 w-4 text-gold-light" />
              <span>Uso y gasto de IA (estimado)</span>
              <span className="rounded-full bg-gold-primary/15 px-2 py-0.5 text-[11px] font-bold text-gold-light">
                {aiStats.model}
              </span>
            </div>
            <button
              onClick={() => setShowAiLogs((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-white/80 hover:bg-white/[0.08]"
            >
              {showAiLogs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showAiLogs ? 'Ocultar detalle' : 'Ver gasto por mensaje'}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5">
              <p className="text-[11px] text-white/50">Hoy ({aiStats.dayKey})</p>
              <p className="mt-0.5 text-lg font-bold text-white">{fmtUsd(aiStats.today.costUsd)}</p>
              <p className="text-[11px] text-white/55">{aiStats.today.requests} peticiones IA · {aiStats.today.totalTokens.toLocaleString('es-BO')} tokens</p>
            </div>
            <div className="rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5">
              <p className="text-[11px] text-white/50">Total acumulado</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-lg font-bold text-gold-light">
                <Coins className="h-4 w-4" />
                {fmtUsd(aiStats.total.costUsd)}
              </p>
              <p className="text-[11px] text-white/55">{aiStats.total.requests} peticiones IA · {aiStats.total.totalTokens.toLocaleString('es-BO')} tokens</p>
            </div>
            <div className="rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5">
              <p className="text-[11px] text-white/50">Respuestas gratis hoy</p>
              <p className="mt-0.5 text-lg font-bold text-emerald-300">{aiStats.today.zeroTokenReplies}</p>
              <p className="text-[11px] text-white/55">Menú y botones ($0.00)</p>
            </div>
            <div className="rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5">
              <p className="text-[11px] text-white/50">Tarifa del modelo</p>
              <p className="mt-0.5 text-xs font-semibold text-white/85">{aiStats.pricingLabel}</p>
              <p className="mt-1 text-[11px] text-white/45">Se descuenta de tus créditos GCP</p>
            </div>
          </div>

          {showAiLogs && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-[#080E12]">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] uppercase tracking-wide text-white/45">
                  <tr>
                    <th className="px-3 py-2">Hora</th>
                    <th className="px-3 py-2">Número</th>
                    <th className="px-3 py-2">Pregunta</th>
                    <th className="px-3 py-2 text-right">Tokens (ent/sal)</th>
                    <th className="px-3 py-2 text-right">Costo est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-white/80">
                  {aiStats.recent.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-white/45">
                        Aún no se registran peticiones IA desde que se activó el contador.
                      </td>
                    </tr>
                  ) : (
                    aiStats.recent.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap px-3 py-2 text-white/55">{formatTime(log.atMs)}</td>
                        <td className="whitespace-nowrap px-3 py-2">+{log.phone}</td>
                        <td className="max-w-[220px] truncate px-3 py-2 text-white/75">{log.preview}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-white/60">
                          {log.inputTokens} / {log.outputTokens}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-gold-light">
                          {fmtUsd(log.costUsd)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="grid h-[72vh] min-h-[520px] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1116] md:grid-cols-[320px_1fr]">
        {/* Lista de conversaciones */}
        <aside
          className={`flex min-h-0 flex-col border-r border-white/10 bg-[#0D141A] ${
            active ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="border-b border-white/10 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white/50">
            Conversaciones ({chats.length})
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/5">
            {loading && chats.length === 0 ? (
              <p className="p-4 text-sm text-white/50">Cargando chats...</p>
            ) : chats.length === 0 ? (
              <p className="p-4 text-sm text-white/50">Todavía no hay mensajes recibidos.</p>
            ) : (
              chats.map((c) => {
                const last = c.history[c.history.length - 1];
                const isSelected = c.phone === selectedPhone;
                return (
                  <button
                    key={c.phone}
                    onClick={() => {
                      setSelectedPhone(c.phone);
                      setError('');
                    }}
                    className={`w-full px-4 py-3.5 text-left transition ${
                      isSelected ? 'bg-gold-primary/12' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-white">{c.name || `+${c.phone}`}</span>
                      <span className="shrink-0 text-[11px] text-white/45">{formatAgo(c.lastUserAtMs)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-white/45">+{c.phone}</p>
                    <p className="mt-1 truncate text-xs text-white/70">
                      {last ? (last.fromAdmin ? 'Tú: ' : last.role === 'model' ? 'IA: ' : '') + last.text : 'Sin mensajes'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.aiPaused ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          <UserCheck className="h-3 w-3" /> En tus manos
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Bot className="h-3 w-3" /> IA activa
                        </span>
                      )}
                      {c.pendingGmail && (
                        <span className="rounded-full bg-gold-primary/15 px-2 py-0.5 text-[10px] font-semibold text-gold-light">
                          Gmail pendiente
                        </span>
                      )}
                      {!c.windowOpen && (
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/55">
                          +24h
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Ventana de chat */}
        <section className={`flex min-h-0 flex-col bg-[#080E12] ${!active ? 'hidden md:flex' : 'flex'}`}>
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-white/50">
              <MessageCircle className="mb-3 h-10 w-10 text-gold-primary/40" />
              <p className="text-base font-semibold text-white/80">Elige una conversación</p>
              <p className="mt-1 max-w-sm text-sm">
                Aquí ves lo que habló el cliente con la IA y puedes responderle directo desde <span className="text-gold-light">+591 73996252</span>.
              </p>
            </div>
          ) : (
            <>
              {/* Header del chat */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D141A] px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    onClick={() => setSelectedPhone('')}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-white/80 md:hidden"
                    aria-label="Volver"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{active.name}</p>
                    <p className="text-xs text-white/50">+{active.phone}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      active.windowOpen
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {active.windowOpen ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" /> Gratis · {formatRemaining(active.windowRemainingMs)}
                      </>
                    ) : (
                      <>
                        <Clock className="h-3.5 w-3.5" /> Ventana 24h cerrada
                      </>
                    )}
                  </span>

                  <button
                    onClick={() => void toggleAi()}
                    disabled={toggling}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      active.aiPaused
                        ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-white/10 text-white/80 hover:bg-white/15'
                    }`}
                  >
                    {active.aiPaused ? (
                      <>
                        <PlayCircle className="h-3.5 w-3.5" /> Reactivar IA
                      </>
                    ) : (
                      <>
                        <PauseCircle className="h-3.5 w-3.5" /> Pausar IA (2h)
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Gmail pendiente */}
              {active.pendingGmail && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold-primary/20 bg-gold-primary/10 px-4 py-2 text-xs text-gold-light">
                  <span className="truncate">
                    Gmail para Play Store: <strong>{active.pendingGmail}</strong>
                  </span>
                  <button
                    onClick={() => void copyGmail(active.pendingGmail)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-gold-primary/20 px-2.5 py-1 font-semibold hover:bg-gold-primary/30"
                  >
                    {copiedGmail === active.pendingGmail ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copiar
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Mensajes */}
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
                {active.history.map((m, idx) => {
                  const isUser = m.role === 'user';
                  const isAdmin = Boolean(m.fromAdmin);
                  return (
                    <div key={`${idx}-${m.atMs || 0}`} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isUser
                            ? 'rounded-tl-sm bg-[#162028] text-white'
                            : isAdmin
                              ? 'rounded-tr-sm bg-emerald-600/85 text-white'
                              : 'rounded-tr-sm border border-gold-primary/20 bg-[#1B1A12] text-white/95'
                        }`}
                      >
                        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                          {isUser ? (
                            active.name
                          ) : isAdmin ? (
                            <>
                              <UserCheck className="h-3 w-3" /> Tú (LlamaGO)
                            </>
                          ) : (
                            <>
                              <Bot className="h-3 w-3 text-gold-light" /> IA LlamaGO
                            </>
                          )}
                          {m.atMs ? <span className="ml-auto font-normal">{formatTime(m.atMs)}</span> : null}
                        </div>
                        {m.text}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {/* Respuestas rápidas */}
              {active.windowOpen && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto border-t border-white/5 bg-[#0B1116] px-4 py-2">
                  {QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr}
                      onClick={() => setDraft(qr)}
                      className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/75 transition hover:border-gold-primary/40 hover:text-white"
                    >
                      {qr.slice(0, 38)}{qr.length > 38 ? '…' : ''}
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <div className="border-t border-red-500/20 bg-red-500/10 px-4 py-2 text-xs text-red-200">{error}</div>
              )}

              {/* Input de envío */}
              <div className="border-t border-white/10 bg-[#0D141A] p-3">
                {active.windowOpen ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendMessage();
                    }}
                    className="flex items-end gap-2"
                  >
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void sendMessage();
                        }
                      }}
                      rows={1}
                      placeholder="Escribe tu respuesta (al enviar se pausa la IA 2h)..."
                      className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-white/10 bg-[#080E12] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-gold-primary/50 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-black transition hover:bg-emerald-400 disabled:opacity-40"
                      aria-label="Enviar mensaje"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <p className="text-center text-xs text-white/55">
                    Pasaron más de 24 h desde el último mensaje del cliente. Desactivamos el envío aquí para que <strong>Meta no te cobre nada</strong>; si vuelve a escribir, se abre de nuevo gratis.
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
