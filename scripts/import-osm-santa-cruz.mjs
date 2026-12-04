/**
 * Descarga de OpenStreetMap (gratis, licencia ODbL) los locales con nombre, barrios y calles de SANTA CRUZ DE LA SIERRA
 * y arma public/places/santa-cruz.json, que la app lee SOLO cuando el teléfono está en Santa Cruz (Riberalta no se toca).
 *   node scripts/import-osm-santa-cruz.mjs
 * Formato compacto: { updated, source, kinds:[...], places:[[nombre, indiceTipo, lat, lng, rango, direccion]] }
 * Vuelve a correrlo de vez en cuando para traer los locales nuevos del mapa.
 */
import fs from 'node:fs';

// Ciudad + área metropolitana cercana (sur, oeste, norte, este), en cuadros para que Overpass no se corte
const S = -17.98, W = -63.36, N = -17.58, E = -62.98, STEP_LAT = 0.1, STEP_LNG = 0.095;
const URLS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];

async function overpass(q) {
  for (let i = 0; i < 10; i++) {
    for (const url of URLS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'LlamaGO-import/1.0' }, body: new URLSearchParams({ data: q }) });
        if (r.ok) return (await r.json()).elements;
      } catch { /* probar el otro */ }
    }
    await new Promise((res) => setTimeout(res, 4000 * (i + 1)));
  }
  throw new Error('Overpass no respondió');
}

// tipo OSM → [categoría del buscador, texto en español]
const KIND = {
  'amenity:pharmacy': ['salud', 'Farmacia'], 'amenity:clinic': ['salud', 'Clínica'], 'amenity:hospital': ['salud', 'Hospital'],
  'amenity:doctors': ['salud', 'Consultorio'], 'amenity:dentist': ['salud', 'Dentista'], 'amenity:veterinary': ['salud', 'Veterinaria'],
  'healthcare:*': ['salud', 'Salud'],
  'amenity:school': ['educacion', 'Colegio'], 'amenity:college': ['educacion', 'Instituto'], 'amenity:university': ['educacion', 'Universidad'],
  'amenity:kindergarten': ['educacion', 'Kínder'], 'amenity:library': ['educacion', 'Biblioteca'],
  'amenity:bank': ['banco', 'Banco'], 'amenity:atm': ['banco', 'Cajero'], 'amenity:bureau_de_change': ['banco', 'Casa de cambio'],
  'amenity:restaurant': ['otro', 'Restaurante'], 'amenity:fast_food': ['otro', 'Comida rápida'], 'amenity:cafe': ['otro', 'Café'],
  'amenity:bar': ['otro', 'Bar'], 'amenity:pub': ['otro', 'Bar'], 'amenity:nightclub': ['otro', 'Discoteca'], 'amenity:ice_cream': ['otro', 'Heladería'],
  'tourism:hotel': ['hotel', 'Hotel'], 'tourism:hostel': ['hotel', 'Hostal'], 'tourism:motel': ['hotel', 'Motel'], 'tourism:guest_house': ['hotel', 'Alojamiento'],
  'tourism:apartment': ['hotel', 'Alojamiento'], 'tourism:chalet': ['hotel', 'Alojamiento'], 'amenity:love_hotel': ['hotel', 'Alojamiento'],
  'tourism:museum': ['otro', 'Museo'], 'tourism:attraction': ['plaza', 'Lugar turístico'],
  'amenity:marketplace': ['mercado', 'Mercado'], 'shop:*': ['mercado', 'Tienda'],
  'leisure:park': ['plaza', 'Parque'], 'leisure:garden': ['plaza', 'Jardín'], 'leisure:playground': ['plaza', 'Parque infantil'],
  'leisure:pitch': ['deporte', 'Cancha'], 'leisure:sports_centre': ['deporte', 'Centro deportivo'], 'leisure:stadium': ['deporte', 'Estadio'],
  'leisure:swimming_pool': ['deporte', 'Piscina'],
  'amenity:fuel': ['servicio', 'Surtidor'], 'amenity:police': ['servicio', 'Policía'], 'amenity:townhall': ['servicio', 'Alcaldía'],
  'amenity:courthouse': ['servicio', 'Juzgado'], 'amenity:post_office': ['servicio', 'Correo'], 'amenity:fire_station': ['servicio', 'Bomberos'],
  'amenity:place_of_worship': ['otro', 'Iglesia'], 'amenity:cinema': ['otro', 'Cine'], 'amenity:community_centre': ['otro', 'Centro comunal'],
  'amenity:bus_station': ['transporte', 'Terminal'], 'amenity:ferry_terminal': ['transporte', 'Puerto'], 'aeroway:aerodrome': ['transporte', 'Aeropuerto'],
  'office:*': ['servicio', 'Oficina'], 'craft:*': ['servicio', 'Taller'], 'historic:*': ['plaza', 'Monumento'],
  'place:neighbourhood': ['otro', 'Barrio'], 'place:suburb': ['otro', 'Barrio'], 'place:hamlet': ['otro', 'Comunidad'], 'place:locality': ['otro', 'Zona'],
  'building:commercial': ['mercado', 'Comercio'],
};
const SHOP = { supermarket: 'Supermercado', clothes: 'Ropa', butcher: 'Carnicería', beverages: 'Bebidas', mobile_phone: 'Celulares', motorcycle: 'Motos', car_repair: 'Taller', florist: 'Florería', bakery: 'Panadería', hardware: 'Ferretería', travel_agency: 'Agencia de viajes', dry_cleaning: 'Lavandería', convenience: 'Tienda' };

function kindOf(t) {
  for (const key of ['amenity', 'shop', 'tourism', 'leisure', 'healthcare', 'office', 'craft', 'aeroway', 'historic', 'place', 'building']) {
    if (!t[key]) continue;
    const exact = KIND[`${key}:${t[key]}`] || KIND[`${key}:*`];
    if (exact) return key === 'shop' && SHOP[t.shop] ? [exact[0], SHOP[t.shop]] : exact;
  }
  return null;
}

const r5 = (n) => Math.round(n * 1e5) / 1e5;
const pos = (e) => (e.center ? [e.center.lat, e.center.lon] : [e.lat, e.lon]);

const tiles = [];
for (let la = S; la < N; la += STEP_LAT) for (let lo = W; lo < E; lo += STEP_LNG) tiles.push([la, lo, la + STEP_LAT, lo + STEP_LNG]);

// Consultas por tipo de dato (más rápidas que "todo lo que tenga nombre"). Cada cuadro se guarda en .cache-scz/ para poder retomar.
const KEYS = ['amenity', 'shop', 'tourism', 'leisure', 'healthcare', 'office', 'craft', 'aeroway', 'historic', 'place'];
fs.mkdirSync('.cache-scz', { recursive: true });
const cached = async (name, q) => {
  const f = `.cache-scz/${name}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const r = await overpass(q);
  fs.writeFileSync(f, JSON.stringify(r));
  return r;
};

const pois = [], streets = [];
let done = 0;
const CONCURRENCY = 2;
const work = tiles.map(([a, b, c, d], n) => async () => {
  const bb = `${a.toFixed(4)},${b.toFixed(4)},${c.toFixed(4)},${d.toFixed(4)}`;
  const p = await cached(`poi-${n}`, `[out:json][timeout:120];(${KEYS.map((k) => `nwr["name"]["${k}"](${bb});`).join('')});out center tags;`);
  const st = await cached(`street-${n}`, `[out:json][timeout:120];way["highway"]["name"](${bb});out center tags;`);
  pois.push(...p); streets.push(...st);
  process.stdout.write(`\rcuadro ${++done}/${tiles.length}  locales ${pois.length}  tramos ${streets.length}   `);
});
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { for (let t = work.shift(); t; t = work.shift()) await t(); }));
console.log();

// Barrios (para decir "Banco Ganadero · Equipetrol")
const barrios = [];
for (const e of pois) if (e.tags.place === 'neighbourhood' || e.tags.place === 'suburb' || e.tags.place === 'quarter') barrios.push([...pos(e), e.tags.name.trim()]);
const nearBarrio = (lat, lng) => {
  let best = '', bd = 0.02 ** 2; // ~2 km
  for (const [la, lo, n] of barrios) { const dd = (la - lat) ** 2 + (lo - lng) ** 2; if (dd < bd) { bd = dd; best = n; } }
  return best;
};

const kinds = [];
const kindIdx = (cat, k) => { const key = `${cat}|${k}`; let x = kinds.findIndex((z) => z.join('|') === key); if (x < 0) { kinds.push([cat, k]); x = kinds.length - 1; } return x; };

const out = [];
const seen = new Set();
for (const e of pois) {
  const k = kindOf(e.tags);
  if (!k) continue;
  const name = e.tags.name.trim();
  if (name.length < 2 || /^santa cruz( de la sierra)?$/i.test(name)) continue;
  const [lat, lng] = pos(e);
  const key = `${name.toLowerCase()}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const street = [e.tags['addr:street'], e.tags['addr:housenumber']].filter(Boolean).join(' ');
  const rank = k[1] === 'Barrio' || k[1] === 'Comunidad' || k[1] === 'Zona' ? 2 : 1;
  out.push([name, kindIdx(k[0], k[1]), r5(lat), r5(lng), rank, street || (rank === 1 ? nearBarrio(lat, lng) : '')]);
}
// Calles: un punto por nombre y por zona (la misma avenida larga se encuentra desde varios lados)
const byStreet = new Map();
for (const e of streets) {
  const n = e.tags.name.trim();
  const [lat, lng] = pos(e);
  const cell = `${n}|${Math.round(lat / 0.03)}|${Math.round(lng / 0.03)}`;
  if (!byStreet.has(cell)) byStreet.set(cell, [n, lat, lng]);
}
const calleIdx = kindIdx('otro', 'Calle');
for (const [n, lat, lng] of byStreet.values()) out.push([n, calleIdx, r5(lat), r5(lng), 3, nearBarrio(lat, lng)]);

fs.mkdirSync('public/places', { recursive: true });
fs.writeFileSync('public/places/santa-cruz.json', JSON.stringify({ updated: new Date().toISOString().slice(0, 10), source: '© OpenStreetMap contributors (ODbL)', kinds, places: out }));
const mb = (fs.statSync('public/places/santa-cruz.json').size / 1e6).toFixed(2);
console.log(`Listo: ${out.filter((p) => p[4] < 3).length} locales/barrios y ${out.filter((p) => p[4] === 3).length} calles → public/places/santa-cruz.json (${mb} MB)`);
