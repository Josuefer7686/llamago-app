'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Camera, Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { compressToLimit } from '@/lib/imageUtils';
import {
  BUSINESS_UI_PRESETS,
  negociosApi,
  type BusinessUiKind,
  type ItemOption,
  type PortalItem,
} from '../types';
import { IosButton, IOS_SPRING, iosInputCls, iosLabelCls } from '../IosPrimitives';

function OptionsGroup({
  title,
  hint,
  list,
  onChange,
}: {
  title: string;
  hint: string;
  list: ItemOption[];
  onChange: (next: ItemOption[]) => void;
}) {
  return (
    <div className="rounded-[18px] border border-white/10 bg-[#121216] p-3.5">
      <p className="text-[14.5px] font-bold text-white">{title}</p>
      <p className="mb-2.5 text-[12.5px] text-[#8E8E96]">{hint}</p>
      <div className="space-y-2">
        {list.map((opt, idx) => (
          <div key={opt.id || idx} className="flex gap-2">
            <input
              aria-label="Nombre"
              className={`${iosInputCls} !h-11 flex-1 !rounded-[12px] !px-3`}
              value={opt.name}
              placeholder="Ej: Familiar"
              maxLength={40}
              onChange={(e) =>
                onChange(list.map((x, j) => (j === idx ? { ...x, name: e.target.value } : x)))
              }
            />
            <input
              aria-label="Precio extra en Bs"
              className={`${iosInputCls} !h-11 !w-22 !rounded-[12px] !px-3`}
              value={opt.extra || ''}
              placeholder="+ Bs"
              inputMode="decimal"
              onChange={(e) =>
                onChange(
                  list.map((x, j) =>
                    j === idx ? { ...x, extra: Number(e.target.value.replace(',', '.')) || 0 } : x
                  )
                )
              }
            />
            <button
              type="button"
              aria-label="Quitar opción"
              onClick={() => onChange(list.filter((_, j) => j !== idx))}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-white/10 text-[#F87171]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {list.length < 12 && (
        <button
          type="button"
          onClick={() =>
            onChange([...list, { id: `o${Date.now().toString(36)}${list.length}`, name: '', extra: 0 }])
          }
          className="mt-2.5 flex h-9 items-center gap-1 text-[13.5px] font-bold text-[#F2CE72]"
        >
          <Plus className="h-4 w-4" /> Agregar opción
        </button>
      )}
    </div>
  );
}

export function NewProductScreen({
  businessKind,
  editing,
  existingCategories,
  customCategories,
  onCategoryAdded,
  onCancel,
  onSaved,
  onLoading,
  onNotify,
}: {
  businessKind: BusinessUiKind;
  editing: PortalItem | null;
  existingCategories: string[];
  customCategories: string[];
  onCategoryAdded: (cat: string) => void;
  onCancel: () => void;
  onSaved: () => Promise<void>;
  onLoading: (msg: string | null) => void;
  onNotify: (title: string, subtitle?: string, tone?: 'gold' | 'emerald' | 'coral') => void;
}) {
  const preset = BUSINESS_UI_PRESETS[businessKind];
  const allCategories = Array.from(
    new Set([...preset.categories, ...customCategories, ...existingCategories].filter(Boolean))
  );

  const [name, setName] = useState(editing?.name || '');
  const [price, setPrice] = useState(editing ? String(editing.price) : '');
  const [description, setDescription] = useState(editing?.description || '');
  const [category, setCategory] = useState<string>(editing?.category || preset.defaultCategory);
  const [photoPreview, setPhotoPreview] = useState<string>(editing?.photo || '');
  const [photoData, setPhotoData] = useState<string>('');
  const [removePhoto, setRemovePhoto] = useState(false);

  const [sizes, setSizes] = useState<ItemOption[]>(editing?.sizes || []);
  const [extras, setExtras] = useState<ItemOption[]>(editing?.extras || []);
  const [sauces, setSauces] = useState<ItemOption[]>(editing?.sauces || []);
  const [showExtras, setShowExtras] = useState(
    !!(editing?.sizes?.length || editing?.extras?.length || editing?.sauces?.length)
  );

  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handlePickPhoto = async (file?: File) => {
    if (!file) return;
    setErr('');
    onLoading('Procesando foto…');
    try {
      const compressed = await compressToLimit(file, 900, 160_000);
      setPhotoPreview(compressed);
      setPhotoData(compressed);
      setRemovePhoto(false);
    } catch {
      setErr('No se pudo usar esa foto. Prueba con otra imagen.');
    }
    onLoading(null);
  };

  const confirmCustomCategory = async () => {
    const clean = customDraft.trim().slice(0, 30);
    if (clean.length < 2) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    setCategory(formatted);
    setCustomDraft('');
    setShowCustomInput(false);
    onCategoryAdded(formatted);
    const res = await negociosApi('/api/restaurant/me', { action: 'addCategory', category: formatted });
    if (res.ok) {
      onNotify('Categoría guardada', `“${formatted}” quedó lista en tu catálogo.`, 'gold');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (name.trim().length < 2) {
      setErr(`Escribe el nombre del ${preset.itemLabel}.`);
      return;
    }
    const p = Number(price.replace(',', '.'));
    if (!(p > 0)) {
      setErr('Pon el precio en Bs (mayor a 0). Por ejemplo: 25');
      return;
    }

    setBusy(true);
    onLoading(editing ? 'Guardando cambios…' : `Guardando ${preset.itemLabel}…`);
    const res = await negociosApi('/api/restaurant/me', {
      action: 'saveItem',
      item: {
        id: editing?.id,
        name: name.trim(),
        price: p,
        description: description.trim(),
        category: category || preset.defaultCategory,
        sizes,
        extras,
        sauces,
        photoData: photoData || undefined,
        removePhoto,
      },
    });
    setBusy(false);
    onLoading(null);

    if (!res.ok) {
      setErr(res.error || 'No se pudo guardar el producto.');
      return;
    }
    onNotify(editing ? 'Producto actualizado' : 'Producto agregado', name.trim(), 'emerald');
    await onSaved();
  };

  return (
    <form
      onSubmit={handleSave}
      className="flex min-h-full flex-col px-5 pb-12 pt-[max(1.1rem,env(safe-area-inset-top))]"
    >
      {/* Encabezado */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={onCancel}
            aria-label="Volver"
            className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-[#E5B84B]"
          >
            <ArrowLeft className="h-6 w-6" />
          </motion.button>
          <h1 className="text-[21px] font-bold tracking-[-0.02em] text-white">
            {editing ? `Editar ${preset.itemLabel}` : `Nuevo ${preset.itemLabel}`}
          </h1>
        </div>
        <span className="rounded-full border border-[#E5B84B]/22 bg-[#E5B84B]/12 px-3 py-1 text-[11px] font-semibold text-[#E5B84B]">
          {preset.label}
        </span>
      </div>

      {/* Selector real de foto (cámara / galería) */}
      <label className="relative flex h-[176px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-[#E5B84B]/55 bg-[#121216] text-center active:scale-[0.99]">
        {photoPreview && !removePhoto ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoPreview}
              alt={name || 'Foto del producto'}
              className="absolute inset-0 h-full w-full object-cover opacity-65"
            />
            <div className="relative z-10 flex flex-col items-center rounded-2xl bg-black/60 px-5 py-3 backdrop-blur-md">
              <Camera className="h-6.5 w-6.5 text-[#F2CE72]" />
              <p className="mt-1 text-[14.5px] font-bold text-white">Toca para cambiar foto</p>
            </div>
          </>
        ) : (
          <>
            <div className="relative mb-2.5 text-[#F2CE72]">
              <Camera className="h-11 w-11 stroke-[1.7]" />
              <Sparkles className="absolute -right-2 -top-1.5 h-5 w-5 text-[#F2CE72]" />
            </div>
            <p className="text-[18px] font-bold tracking-[-0.02em] text-white">
              Toca para subir una foto
            </p>
            <p className="mt-1 text-[13px] text-[#9A9AA2]">Con foto se vende mucho más.</p>
          </>
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            void handlePickPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>

      {photoPreview && !removePhoto && (
        <button
          type="button"
          onClick={() => {
            setPhotoPreview('');
            setPhotoData('');
            setRemovePhoto(true);
          }}
          className="mt-2 self-end text-[13px] font-semibold text-[#F87171]"
        >
          Quitar foto
        </button>
      )}

      {/* Campos */}
      <div className="mt-5 space-y-4">
        <div>
          <label className={iosLabelCls}>{preset.titleLabel}</label>
          <input
            className={`${iosInputCls} !h-[50px]`}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder={preset.itemPlaceholder}
          />
        </div>

        <div>
          <label className={iosLabelCls}>Precio (Bs)</label>
          <div className="relative flex items-center">
            <input
              inputMode="decimal"
              className={`${iosInputCls} !h-[50px] pr-12 font-semibold`}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Ej: 25"
            />
            <span className="pointer-events-none absolute right-4 text-[15px] font-semibold text-[#8E8E96]">
              Bs
            </span>
          </div>
        </div>

        <div>
          <label className={iosLabelCls}>Descripción corta</label>
          <input
            className={`${iosInputCls} !h-[50px]`}
            value={description}
            maxLength={140}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={preset.descPlaceholder}
          />
        </div>

        {/* Categorías + personalizada */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[14px] font-medium text-[#D0D0D6]">Categoría</p>
            <span className="text-[12px] text-[#8E8E96]">Elige o crea una</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const active = category === cat;
              return (
                <motion.button
                  key={cat}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setCategory(cat)}
                  className={`h-9.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#F2CE72] text-[#0B0B0D] shadow-[0_4px_14px_rgba(229,184,75,0.28)]'
                      : 'border border-white/12 bg-[#141418] text-white/85'
                  }`}
                >
                  {cat}
                </motion.button>
              );
            })}

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setShowCustomInput((v) => !v)}
              className={`inline-flex h-9.5 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-[13.5px] font-semibold transition-colors ${
                showCustomInput
                  ? 'border-[#F2CE72] bg-[#E5B84B]/18 text-[#F2CE72]'
                  : 'border-[#E5B84B]/55 bg-[#141418] text-[#E5B84B]'
              }`}
            >
              <Plus
                className={`h-4 w-4 transition-transform duration-200 ${
                  showCustomInput ? 'rotate-45' : ''
                }`}
              />
              Personalizada
            </motion.button>
          </div>

          <AnimatePresence>
            {showCustomInput && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={IOS_SPRING}
                className="overflow-hidden"
              >
                <div className="mt-3 flex gap-2 rounded-[16px] border border-[#E5B84B]/35 bg-[#141418] p-2">
                  <input
                    value={customDraft}
                    maxLength={30}
                    onChange={(e) => setCustomDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void confirmCustomCategory();
                      }
                    }}
                    placeholder={
                      businessKind === 'store'
                        ? 'Ej: Licorería, Papelería…'
                        : 'Ej: Pastas, Sopas, Jugos…'
                    }
                    className="h-10 flex-1 bg-transparent px-2.5 text-[16px] text-white placeholder:text-[#7E7E85] outline-none"
                    autoFocus
                  />
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => void confirmCustomCategory()}
                    className="inline-flex h-10 shrink-0 items-center gap-1 rounded-[12px] bg-[#F2CE72] px-3.5 text-[13.5px] font-bold text-[#0B0B0D]"
                  >
                    <Check className="h-4 w-4 stroke-[2.5]" /> Agregar
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Tamaños, presentaciones o extras reales */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => setShowExtras((v) => !v)}
          className="flex h-11.5 w-full items-center justify-center gap-2 rounded-[14px] border border-white/12 bg-[#141418] text-[14px] font-semibold text-[#E5B84B]"
        >
          <Plus
            className={`h-4.5 w-4.5 transition-transform duration-200 ${
              showExtras ? 'rotate-45' : ''
            }`}
          />
          {businessKind === 'store'
            ? 'Agregar presentaciones o variantes (opcional)'
            : 'Agregar tamaños, extras o salsas (opcional)'}
        </motion.button>

        <AnimatePresence>
          {showExtras && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={IOS_SPRING}
              className="overflow-hidden"
            >
              <div className="space-y-3 pt-1">
                <OptionsGroup
                  title={businessKind === 'store' ? 'Presentaciones' : 'Tamaños'}
                  hint="El cliente elige una opción. Ej: Personal, Familiar (+ Bs 15)."
                  list={sizes}
                  onChange={setSizes}
                />
                <OptionsGroup
                  title="Extras"
                  hint="El cliente puede elegir varios. Ej: Queso extra (+ Bs 3)."
                  list={extras}
                  onChange={setExtras}
                />
                {businessKind === 'restaurant' && (
                  <OptionsGroup
                    title="Salsas"
                    hint="Ej: Llajua, Mayonesa (0 si es gratis)."
                    list={sauces}
                    onChange={setSauces}
                  />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {err && (
          <p
            role="alert"
            className="rounded-[14px] border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-[13.5px] font-medium text-[#FCA5A5]"
          >
            {err}
          </p>
        )}
      </div>

      {/* Acciones */}
      <div className="mt-6 space-y-2.5">
        <IosButton type="submit" disabled={busy} className="!rounded-full">
          Guardar {preset.itemLabel}
        </IosButton>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onCancel}
          className="flex h-10 w-full items-center justify-center text-[15px] font-medium text-[#A3A3AB]"
        >
          Cancelar
        </motion.button>
      </div>
    </form>
  );
}
