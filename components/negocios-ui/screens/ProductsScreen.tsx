'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  BUSINESS_UI_PRESETS,
  fmtBs,
  type BusinessUiKind,
  type PortalItem,
} from '../types';
import { IosButton, IosSheet, IosSwitch, IOS_SPRING } from '../IosPrimitives';

export function ProductsScreen({
  businessKind,
  products,
  onToggleAvailable,
  onAddNew,
  onEdit,
  onDelete,
}: {
  businessKind: BusinessUiKind;
  products: PortalItem[];
  onToggleAvailable: (id: string, next: boolean) => void;
  onAddNew: () => void;
  onEdit: (product: PortalItem) => void;
  onDelete: (id: string) => void;
}) {
  const preset = BUSINESS_UI_PRESETS[businessKind];
  const [confirmTarget, setConfirmTarget] = useState<PortalItem | null>(null);
  const [query, setQuery] = useState('');

  const showSearch = businessKind === 'store' || products.length > 5;
  const filtered = query.trim()
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          (p.category || '').toLowerCase().includes(query.toLowerCase())
      )
    : products;

  const categoryOrder = Array.from(new Set(filtered.map((p) => p.category || 'Menú')));
  const grouped = categoryOrder.map((category) => ({
    category,
    items: filtered.filter((p) => (p.category || 'Menú') === category),
  }));

  return (
    <div className="px-5 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Encabezado */}
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-[31px] font-bold tracking-[-0.03em] text-white">
          {businessKind === 'store' ? 'Mi inventario' : 'Mis productos'}
        </h1>
        <span className="text-[14px] font-medium text-[#9A9AA2]">{products.length} en total</span>
      </div>

      {/* Buscador rápido */}
      {showSearch && (
        <div className="mt-3.5 flex h-[46px] items-center gap-2.5 rounded-[14px] border border-white/10 bg-[#141418] px-3.5 focus-within:border-[#E5B84B]/60">
          <Search className="h-4.5 w-4.5 shrink-0 text-[#8E8E96]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto o categoría…"
            className="h-full flex-1 bg-transparent text-[16px] text-white placeholder:text-[#7E7E85] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white/75"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Botón principal Agregar */}
      <div className="mt-4">
        <IosButton onClick={onAddNew} className="!h-[54px] !rounded-[16px]">
          <Plus className="h-5 w-5 stroke-[2.5]" /> {preset.addLabel}
        </IosButton>
      </div>

      {/* Lista agrupada */}
      <div className="mt-6 space-y-6">
        {products.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-white/12 bg-[#111115] p-6 text-center text-[15px] text-[#9A9AA2]">
            Todavía no agregaste {businessKind === 'store' ? 'productos' : 'platos'}. Toca el botón
            dorado de arriba para subir el primero.
          </div>
        ) : grouped.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-white/12 p-6 text-center text-[14.5px] text-[#9A9AA2]">
            No encontramos resultados para “{query}”.
          </div>
        ) : (
          grouped.map(({ category, items }) => (
            <section key={category}>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-[12.5px] font-bold uppercase tracking-[0.08em] text-[#E5B84B]">
                  {category}
                </h2>
                <span className="text-[12px] text-[#8E8E96]">{items.length}</span>
              </div>
              <div className="space-y-3">
                {items.map((item, idx) => {
                  const avail = item.available !== false;
                  return (
                    <motion.article
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: avail ? 1 : 0.62, y: 0 }}
                      transition={{ ...IOS_SPRING, delay: Math.min(idx * 0.03, 0.25) }}
                      className="rounded-[20px] border border-white/10 bg-[#141418] p-3.5"
                    >
                      <div className="flex items-center gap-3.5">
                        {item.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.photo}
                            alt={item.name}
                            className={`h-16 w-16 shrink-0 rounded-[14px] object-cover transition-opacity duration-200 ${
                              avail ? '' : 'grayscale-[45%]'
                            }`}
                          />
                        ) : (
                          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[14px] bg-white/[0.06] text-2xl">
                            {businessKind === 'store' ? '🛍️' : '🍽️'}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[16.5px] font-bold tracking-[-0.01em] text-white">
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-[15.5px] font-semibold text-[#E5B84B]">
                            {fmtBs(item.price)}
                          </p>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9 }}
                          onClick={() => onEdit(item)}
                          aria-label={`Editar ${item.name}`}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] border border-white/12 bg-[#1A1A20] text-[#D4D4D8]"
                        >
                          <Pencil className="h-4.5 w-4.5" />
                        </motion.button>
                      </div>

                      <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.07] pt-3">
                        <div className="flex items-center gap-3">
                          <IosSwitch
                            checked={avail}
                            onChange={(next) => onToggleAvailable(item.id, next)}
                            label={`Disponibilidad de ${item.name}`}
                          />
                          <span
                            className={`text-[14.5px] font-semibold transition-colors ${
                              avail ? 'text-[#34D399]' : 'text-[#8E8E96]'
                            }`}
                          >
                            {avail ? 'Disponible' : 'Agotado'}
                          </span>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          onClick={() => setConfirmTarget(item)}
                          aria-label={`Borrar ${item.name}`}
                          className="grid h-10 w-10 place-items-center rounded-xl text-[#F87171]/90 active:bg-[#F87171]/12"
                        >
                          <Trash2 className="h-5 w-5" />
                        </motion.button>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Confirmación de borrado real */}
      <IosSheet
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        title={`¿Borrar ${preset.itemLabel}?`}
      >
        <p className="mb-5 text-[15px] leading-relaxed text-[#A3A3AB]">
          Vas a eliminar <span className="font-semibold text-white">{confirmTarget?.name}</span> de
          tu catálogo en LlamaGO. Esta acción no se puede deshacer.
        </p>
        <div className="space-y-2.5">
          <IosButton
            variant="danger"
            onClick={() => {
              if (confirmTarget) onDelete(confirmTarget.id);
              setConfirmTarget(null);
            }}
          >
            Sí, borrar definitivamente
          </IosButton>
          <IosButton variant="ghost" onClick={() => setConfirmTarget(null)}>
            Cancelar
          </IosButton>
        </div>
      </IosSheet>
    </div>
  );
}
