import type { ErrandsFareConfig } from './fares';

export type ErrandCategory = 'SHOPPING' | 'PICKUP_DROP' | 'CUSTOM';

export type ErrandStatus =
  | 'SEARCHING_DRIVER'
  | 'AWAITING_BASE_QR'
  | 'VERIFYING_BASE'
  | 'GOING_TO_PLACE'
  | 'AT_PLACE'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'CANCELLED';

export type ErrandChatType = 'TEXT' | 'QR' | 'RECEIPT' | 'PHOTO' | 'SYSTEM';

export const ERRAND_ACTIVE_STATUSES: ErrandStatus[] = [
  'SEARCHING_DRIVER',
  'AWAITING_BASE_QR',
  'VERIFYING_BASE',
  'GOING_TO_PLACE',
  'AT_PLACE',
  'DELIVERING',
];

export const ERRAND_LABELS: Record<ErrandStatus, string> = {
  SEARCHING_DRIVER: 'Buscando conductor',
  AWAITING_BASE_QR: 'Esperando pago base QR',
  VERIFYING_BASE: 'Verificando comprobante',
  GOING_TO_PLACE: 'Yendo al lugar',
  AT_PLACE: 'Comprando / en el lugar',
  DELIVERING: 'En camino a entregar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

export const CATEGORY_LABELS: Record<ErrandCategory, string> = {
  SHOPPING: 'Comprar algo',
  PICKUP_DROP: 'Recoger o enviar',
  CUSTOM: 'Otro mandado',
};

export interface ErrandBreakdown {
  baseBs: number;
  extraKm: number;
  distanceFeeBs: number;
  waitMinutes: number;
  billableWaitMin: number;
  waitFeeBs: number;
  currentTotalBs: number;
  extraToCollectBs: number;
}

const halfBs = (v: number) => Math.round(v * 2) / 2;

export function calcErrandBreakdown(
  routeKm: number,
  waitMinutes: number,
  cfg: ErrandsFareConfig,
): ErrandBreakdown {
  const safeKm = Math.max(0, Number.isFinite(routeKm) ? routeKm : 0);
  const safeWait = Math.max(0, Number.isFinite(waitMinutes) ? waitMinutes : 0);
  const baseBs = cfg.baseBs;
  const extraKm = Math.max(0, Math.round((safeKm - cfg.includedKm) * 100) / 100);
  const distanceFeeBs = halfBs(extraKm * cfg.perKmExtraBs);
  const billableWaitMin = Math.max(0, Math.floor(safeWait) - cfg.freeWaitMin);
  const waitFeeBs = Math.min(cfg.maxWaitFeeBs, halfBs(billableWaitMin * cfg.waitPerMinBs));
  const currentTotalBs = halfBs(baseBs + distanceFeeBs + waitFeeBs);
  const extraToCollectBs = Math.max(0, halfBs(currentTotalBs - baseBs));
  return {
    baseBs,
    extraKm,
    distanceFeeBs,
    waitMinutes: Math.floor(safeWait),
    billableWaitMin,
    waitFeeBs,
    currentTotalBs,
    extraToCollectBs,
  };
}

export function cleanErrandImage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return null;
  if (s.length > 650_000) return null;
  return s;
}

export const cleanErrandText = (raw: unknown, max = 320) =>
  String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
