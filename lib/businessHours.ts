/**
 * Evalúa automáticamente si un restaurante o tienda está abierto según su texto de horario
 * en hora de Bolivia (UTC-4, America/La_Paz).
 *
 * Soporta formatos comunes como:
 * - "Lunes a domingo 08:00 a 24:00"
 * - "Lunes a Sábado 09:00 - 21:30"
 * - "18:00 a 02:00" (cruza medianoche)
 * - "8:00 AM - 10:00 PM"
 * - "24 horas" / "24/7"
 */
const DAY_MAP: Record<string, number> = {
  domingo: 0,
  dom: 0,
  lunes: 1,
  lun: 1,
  martes: 2,
  mar: 2,
  miercoles: 3,
  mie: 3,
  jueves: 4,
  jue: 4,
  viernes: 5,
  vie: 5,
  sabado: 6,
  sab: 6,
};

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function parseTimeToMinutes(hourStr: string, minStr?: string, ampm?: string): number | null {
  let h = Number(hourStr);
  const m = minStr ? Number(minStr) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || m < 0 || m > 59) return null;
  const ap = (ampm || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h === 24 && m === 0) return 24 * 60;
  if (h < 0 || h > 23) return null;
  return h * 60 + m;
}

export function isBusinessOpenNow(hours?: string | null, manualOpen = true, nowMs = Date.now()): boolean {
  // Si el dueño o admin lo cerró manualmente (ej. feriado/emergencia), se respeta.
  if (!manualOpen) return false;

  const raw = stripAccents(String(hours || '').trim());
  if (!raw) return true;
  if (raw.includes('24 horas') || raw.includes('24/7') || raw.includes('24hrs')) return true;

  // Hora actual en Bolivia (UTC-4 fijo, sin DST)
  const bo = new Date(nowMs - 4 * 60 * 60 * 1000);
  const today = bo.getUTCDay(); // 0=Dom .. 6=Sab
  const nowMin = bo.getUTCHours() * 60 + bo.getUTCMinutes();

  // 1. Verificar rango de días si está especificado (ej. "lunes a sabado", "lun-vie")
  const dayRange = raw.match(
    /\b(domingo|dom|lunes|lun|martes|mar|miercoles|mie|jueves|jue|viernes|vie|sabado|sab)\s*(?:a|-|–|hasta)\s*(domingo|dom|lunes|lun|martes|mar|miercoles|mie|jueves|jue|viernes|vie|sabado|sab)\b/,
  );
  if (dayRange) {
    const startDay = DAY_MAP[dayRange[1]];
    const endDay = DAY_MAP[dayRange[2]];
    if (startDay != null && endDay != null) {
      const inDayRange =
        startDay <= endDay
          ? today >= startDay && today <= endDay
          : today >= startDay || today <= endDay;
      if (!inDayRange) return false;
    }
  }

  // 2. Extraer rango horario (ej. "08:00 a 22:00", "8:30 am - 10:00 pm", "18:00 a 02:00")
  const timeRange = raw.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:a|-|–|hasta)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/,
  );
  if (!timeRange) {
    // Si no pudimos interpretar el texto de horario, no bloqueamos el local.
    return manualOpen;
  }

  const openMin = parseTimeToMinutes(timeRange[1], timeRange[2], timeRange[3]);
  const closeMin = parseTimeToMinutes(timeRange[4], timeRange[5], timeRange[6]);
  if (openMin == null || closeMin == null) return manualOpen;

  if (openMin === closeMin) return true;
  if (closeMin > openMin) {
    // Horario normal dentro del mismo día (ej. 08:00 a 22:00 o 08:00 a 24:00)
    return nowMin >= openMin && nowMin < closeMin;
  }
  // Horario que cruza la medianoche (ej. 18:00 a 02:00)
  return nowMin >= openMin || nowMin < closeMin;
}
