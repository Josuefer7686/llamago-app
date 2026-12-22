/**
 * Velocímetro GPS en km/h + evaluación de frescura de señal del conductor.
 * Espejo exacto de `llamago_flutter/lib/data/services/gps_speedometer.dart`.
 */

const DEADZONE_KMH = 2.5;
const MAX_KMH = 130;
const SMOOTHING_ALPHA = 0.35;

export class GpsSpeedometer {
  private speedKmh = 0;
  private lastLat: number | null = null;
  private lastLng: number | null = null;
  private lastAt = 0;

  get value(): number {
    return this.speedKmh;
  }

  reset() {
    this.speedKmh = 0;
    this.lastLat = null;
    this.lastLng = null;
    this.lastAt = 0;
  }

  update(params: {
    lat: number;
    lng: number;
    speedMps: number | null | undefined;
    accuracyMeters: number | null | undefined;
    timestampMs?: number;
  }): number {
    const now = params.timestampMs || Date.now();
    const acc = typeof params.accuracyMeters === 'number' && Number.isFinite(params.accuracyMeters)
      ? params.accuracyMeters
      : 999;
    let rawKmh: number | null = null;

    if (
      typeof params.speedMps === 'number' &&
      Number.isFinite(params.speedMps) &&
      params.speedMps >= 0 &&
      acc <= 60
    ) {
      rawKmh = params.speedMps * 3.6;
    }

    if (rawKmh === null && this.lastLat !== null && this.lastLng !== null && this.lastAt > 0) {
      const dtMs = now - this.lastAt;
      if (dtMs >= 800 && dtMs <= 30_000 && acc <= 45) {
        const distM = haversineMeters(this.lastLat, this.lastLng, params.lat, params.lng);
        rawKmh = distM >= 3 ? (distM / (dtMs / 1000)) * 3.6 : 0;
      }
    }

    this.lastLat = params.lat;
    this.lastLng = params.lng;
    this.lastAt = now;

    if (rawKmh === null || !Number.isFinite(rawKmh)) return this.speedKmh;
    const clamped = Math.max(0, Math.min(MAX_KMH, rawKmh));

    if (clamped < DEADZONE_KMH) {
      this.speedKmh = this.speedKmh < 4 ? 0 : this.speedKmh * 0.45;
      if (this.speedKmh < DEADZONE_KMH) this.speedKmh = 0;
    } else if (this.speedKmh === 0) {
      this.speedKmh = clamped;
    } else {
      this.speedKmh = this.speedKmh + (clamped - this.speedKmh) * SMOOTHING_ALPHA;
    }
    return this.speedKmh;
  }
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type DriverSignalLevel = 'live' | 'slow' | 'stale';

export function formatSignalAge(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m} min` : `${m}m ${rem}s`;
}

/**
 * Umbrales tolerantes para conexiones lentas en Bolivia:
 * - ≤ 25 s: En vivo
 * - 26–65 s: Conexión lenta
 * - > 65 s: Sin señal reciente
 */
export function evaluateDriverSignal(
  lastActiveMs: number | undefined,
  nowMs: number,
  speedKmh: number = 0,
): { level: DriverSignalLevel; ageSeconds: number; label: string } {
  const speedPart = speedKmh >= DEADZONE_KMH ? `${Math.round(speedKmh)} km/h` : 'En parada';
  if (!lastActiveMs || lastActiveMs <= 0) {
    return { level: 'live', ageSeconds: 0, label: `En vivo · ${speedPart}` };
  }
  const ageSec = Math.max(0, Math.floor((nowMs - lastActiveMs) / 1000));
  if (ageSec <= 25) {
    return { level: 'live', ageSeconds: ageSec, label: `En vivo · ${speedPart}` };
  }
  const ageText = formatSignalAge(ageSec);
  if (ageSec <= 65) {
    return { level: 'slow', ageSeconds: ageSec, label: `Conexión lenta · hace ${ageText}` };
  }
  return { level: 'stale', ageSeconds: ageSec, label: `Sin señal reciente · hace ${ageText}` };
}
