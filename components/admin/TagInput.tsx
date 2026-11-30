'use client';

import { useRef, useState } from 'react';
import { X } from 'lucide-react';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);

/**
 * Campo de "cuadritos": escribes un nombre, Enter (o coma) y queda en un cuadrito.
 * Borrar con la ✕ o con la tecla ← Borrar cuando el campo está vacío. Pegar "a, b, c" crea varios.
 */
export function TagInput({ id, value, onChange, placeholder, max = 10 }: { id?: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  const add = (raw: string) => {
    const parts = raw.split(/[,;\n]/).map(clean).filter((p) => p.length >= 2);
    if (!parts.length) return;
    const next = [...value];
    for (const p of parts) if (next.length < max && !next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setText('');
  };

  return (
    <div
      onClick={() => ref.current?.focus()}
      className="flex min-h-11 w-full cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-surface-2 px-2 py-1.5 focus-within:border-gold-primary/60"
    >
      {value.map((tag) => (
        <span key={tag} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-gold-primary/40 bg-gold-primary/15 py-1 pl-2.5 pr-1 text-sm font-semibold text-gold-light">
          <span className="truncate">{tag}</span>
          <button type="button" aria-label={`Quitar ${tag}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((t) => t !== tag)); }} className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-gold-light/80 hover:bg-white/10 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      {value.length < max && (
        <input
          id={id} ref={ref} value={text}
          onChange={(e) => { const v = e.target.value; if (/[,;]/.test(v)) add(v); else setText(v); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Tab') { if (text.trim()) { e.preventDefault(); add(text); } }
            else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => text.trim() && add(text)}
          onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/[,;\n]/.test(t)) { e.preventDefault(); add(text + t); } }}
          placeholder={value.length ? 'Agregar otro…' : placeholder}
          enterKeyHint="enter" autoComplete="off"
          className="h-8 min-w-[8rem] flex-1 bg-transparent px-1.5 text-[15px] text-white outline-none placeholder:text-text-secondary"
        />
      )}
    </div>
  );
}
