'use client';

import {
  BellRing,
  Bug,
  ChevronRight,
  Eraser,
  Flame,
  MapPin,
  MessageSquareText,
  Radio,
  ShieldCheck,
  Store,
  Tag,
  Trophy,
  UserX,
  UtensilsCrossed,
} from 'lucide-react';
import { ADMIN_COLLECTIONS, GROUP_LABELS, type CollectionGroupId } from '@/lib/adminCollections';

interface AdminMoreMenuProps {
  counts: Record<string, number | null>;
  onOpen: (id: string) => void;
  onCleanup: () => void;
  cleaning: boolean;
}

const TOOL_ITEMS: { id: string; label: string; icon: typeof Radio; accent?: string }[] = [
  { id: 'livemap', label: 'Mapa en vivo', icon: Radio, accent: 'text-[#FFC61A]' },
  { id: 'demand', label: 'Demanda y zonas calientes', icon: Flame, accent: 'text-[#FFC61A]' },
  { id: 'ridechats', label: 'Chats de viajes', icon: MessageSquareText, accent: 'text-[#FFC61A]' },
  { id: 'messages', label: 'Mensajes y avisos', icon: BellRing },
  { id: 'fares', label: 'Tarifas', icon: Tag },
  { id: 'places', label: 'Lugares del buscador', icon: MapPin },
  { id: 'rewards', label: 'Recompensas', icon: Trophy },
  { id: 'delivery', label: 'Restaurantes, tiendas y menú', icon: UtensilsCrossed },
  { id: 'requests', label: 'Negocios nuevos', icon: Store },
  { id: 'playtest', label: 'Prueba Play Store', icon: ShieldCheck, accent: 'text-[#22C55E]' },
  { id: 'unfinished', label: 'Sin terminar verificación', icon: UserX },
  { id: 'errors', label: 'Errores de la app', icon: Bug, accent: 'text-[#F43F5E]' },
];

/**
 * Pantalla "Menú Más y Colecciones (BD)" — fiel a la Pantalla 6 de la Hoja 3.
 * Diseño plano matte OLED 60fps: cero blur, bordes 1px `#1F2937`, conteos tabulares.
 */
export function AdminMoreMenu({ counts, onOpen, onCleanup, cleaning }: AdminMoreMenuProps) {
  const groups = (Object.keys(GROUP_LABELS) as CollectionGroupId[]).map((g) => ({
    id: g,
    label: GROUP_LABELS[g],
    items: ADMIN_COLLECTIONS.filter((c) => c.group === g),
  }));

  return (
    <div className="mx-auto w-full max-w-md pb-24">
      <header className="mb-4">
        <h1 className="font-display text-2xl font-extrabold text-[#F9FAFB]">Menú Más</h1>
        <p className="text-xs text-[#9CA3AF]">Herramientas y colecciones de base de datos</p>
      </header>

      {/* Herramientas de operación y crecimiento */}
      <section className="mb-5">
        <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
          Operación y crecimiento
        </p>
        <div className="divide-y divide-[#1F2937] overflow-hidden rounded-2xl border border-[#1F2937] bg-[#0E141B]">
          {TOOL_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpen(item.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-[#161E27]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className={`h-4 w-4 shrink-0 ${item.accent || 'text-[#9CA3AF]'}`} aria-hidden />
                  <span className="truncate text-sm font-semibold text-[#F9FAFB]">{item.label}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden />
              </button>
            );
          })}
        </div>
      </section>

      {/* Colecciones de Firestore agrupadas por categoría */}
      {groups.map((g) => (
        <section key={g.id} className="mb-4">
          <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            {g.label}
          </p>
          <div className="divide-y divide-[#1F2937] overflow-hidden rounded-2xl border border-[#1F2937] bg-[#0E141B]">
            {g.items.map((col) => {
              const count = counts[col.id];
              const isAlert = col.id === 'sos_alerts' && typeof count === 'number' && count > 0;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onOpen(col.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-[#161E27]"
                >
                  <span className="truncate text-sm font-medium text-[#F9FAFB]">{col.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {isAlert && <span className="h-2 w-2 rounded-full bg-[#F43F5E]" />}
                    {typeof count === 'number' && (
                      <span className="text-xs font-bold tabular-nums text-[#9CA3AF]">{count}</span>
                    )}
                    <ChevronRight className="h-4 w-4 text-[#6B7280]" aria-hidden />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {/* Botón limpiar datos viejos */}
      <button
        type="button"
        onClick={onCleanup}
        disabled={cleaning}
        className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#F43F5E]/40 bg-[#0E141B] text-sm font-bold text-[#F43F5E] active:bg-[#161E27] disabled:opacity-50"
      >
        <Eraser className="h-4 w-4" aria-hidden />
        {cleaning ? 'Limpiando…' : 'Limpiar datos viejos'}
      </button>
    </div>
  );
}
