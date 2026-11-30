/**
 * Sube los lugares de data/places-seed.json (OpenStreetMap + Overture) al documento system_config/places,
 * donde se editan desde /admin → Lugares. No pisa lo que ya existe (mismo nombre a < 150 m).
 *   node scripts/seed-places.mjs            → muestra cuántos agregaría
 *   node scripts/seed-places.mjs --yes      → los agrega
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import admin from 'firebase-admin';

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(Buffer.from(env.FIREBASE_SERVICE_ACCOUNT_B64, 'base64').toString())) });
const db = admin.firestore();
const ref = db.doc('system_config/places');

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 109);

const seed = JSON.parse(fs.readFileSync('data/places-seed.json', 'utf8')).places;
const now = Date.now();
const res = await db.runTransaction(async (tx) => {
  const items = (await tx.get(ref)).data()?.items || [];
  let added = 0;
  for (const p of seed) {
    if (items.some((x) => fold(x.name) === fold(p.n) && km(x, p) < 0.15)) continue;
    items.push({
      id: crypto.randomUUID().replace(/-/g, '').slice(0, 14),
      name: p.n, category: p.c, kind: p.k, source: p.src === 'ovt' ? 'ovt' : 'osm', rank: p.r,
      address: '', lat: p.lat, lng: p.lng, aliases: [], active: true, createdAtMs: now, updatedAtMs: now,
    });
    added++;
  }
  if (process.argv.includes('--yes')) tx.set(ref, { items, updatedAtMs: now });
  return { added, total: items.length };
});
console.log(process.argv.includes('--yes') ? `Agregados ${res.added}. Total: ${res.total}` : `Agregaría ${res.added} (total ${res.total}). Corre con --yes para guardar.`);
process.exit(0);
