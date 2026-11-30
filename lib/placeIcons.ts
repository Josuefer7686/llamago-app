/** Iconos de referencia del mapa: dibujo + color según el tipo de lugar (SVG en texto, para Leaflet). */

const P = {
  salud: 'M12 6v12M6 12h12',
  educacion: 'M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5',
  banco: 'M3 21h18M5 21V11M9.5 21V11M14.5 21V11M19 21V11M2 10l10-6 10 6z',
  hotel: 'M2 20V8M2 16h20M22 20v-8a2 2 0 0 0-2-2H10v6M6.5 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  mercado: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  plaza: 'M12 22v-6M5 16h14L12 3z',
  deporte: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 2c3 3 3 17 0 20M12 2c-3 3-3 17 0 20M2 12h20',
  transporte: 'M5 18V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12zM5 12h14M8 21v-3M16 21v-3M8 8h8',
  servicio: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z',
  comida: 'M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3zm0 0v7',
  iglesia: 'M12 2v20M7 7h10',
  lugar: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
} as const;

type Look = { path: string; color: string };

const BY_CAT: Record<string, Look> = {
  salud: { path: P.salud, color: '#F87171' },
  educacion: { path: P.educacion, color: '#60A5FA' },
  banco: { path: P.banco, color: '#34D399' },
  hotel: { path: P.hotel, color: '#A78BFA' },
  mercado: { path: P.mercado, color: '#FB923C' },
  plaza: { path: P.plaza, color: '#4ADE80' },
  deporte: { path: P.deporte, color: '#2DD4BF' },
  transporte: { path: P.transporte, color: '#38BDF8' },
  servicio: { path: P.servicio, color: '#CBD5E1' },
  otro: { path: P.lugar, color: '#E5E7EB' },
};

const FOOD = /restaur|comida|caf|bar|pub|helad|pizz|poll|discot|m[uú]sica|karaoke|evento/i;

export function placeLook(category?: string, kind?: string): Look {
  if (kind && FOOD.test(kind)) return { path: P.comida, color: '#FCEA0D' };
  if (kind && /iglesia|parroquia|templo/i.test(kind)) return { path: P.iglesia, color: '#F5F5F4' };
  return BY_CAT[category || 'otro'] || BY_CAT.otro;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** HTML del marcador: círculo oscuro con borde de color + nombre debajo (si `label`). */
export function placeIconHtml(category: string | undefined, kind: string | undefined, name: string, label: boolean) {
  const { path, color } = placeLook(category, kind);
  return `<div style="position:relative;width:26px;height:26px">
    <div style="width:26px;height:26px;border-radius:50%;background:#0C0C0C;border:2px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.6)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
    </div>
    ${label ? `<div style="position:absolute;top:28px;left:50%;transform:translateX(-50%);white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis;font:600 11px/1.2 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000,0 0 4px #000">${esc(name)}</div>` : ''}
  </div>`;
}
