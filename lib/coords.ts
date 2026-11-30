/**
 * Lee coordenadas escritas a mano o pegadas:
 *  "-11.0055, -66.0700" · "-11.0055 -66.07" · enlaces con "@-11.0055,-66.07" · "!3d-11.0055!4d-66.07" · "?q=-11.0055,-66.07"
 * Devuelve null si no entiende. Corrige el orden si vienen al revés (lng, lat).
 */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const t = text.trim().replace(/%2C/gi, ',');
  if (!t) return null;
  const pick = (a: string, b: string) => {
    let lat = Number(a), lng = Number(b);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 30 && Math.abs(lng) < 30) [lat, lng] = [lng, lat]; // en Bolivia la latitud es ~-11 y la longitud ~-66
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  };
  const d34 = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (d34) return pick(d34[1], d34[2]);
  const at = t.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (at) return pick(at[1], at[2]);
  const pair = t.match(/(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/);
  if (pair) return pick(pair[1], pair[2]);
  return null;
}

export const fmtCoords = (p: { lat: number; lng: number }) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
