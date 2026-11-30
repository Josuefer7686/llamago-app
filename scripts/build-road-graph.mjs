#!/usr/bin/env node
/**
 * Arma el "mapa de calles" de Riberalta para el GPS propio de LlamaGO.
 * Baja las calles de OpenStreetMap (gratis, licencia ODbL) y guarda un grafo
 * compacto en public/roads/riberalta.json que el teléfono usa para calcular rutas
 * sin internet extra ni Google.
 *
 *   node scripts/build-road-graph.mjs              # baja de Overpass
 *   node scripts/build-road-graph.mjs --from f.json  # usa un archivo de Overpass ya bajado
 */
import fs from 'node:fs';
import path from 'node:path';

const BBOX = '-11.06,-66.13,-10.95,-66.02'; // sur, oeste, norte, este
const URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CLASSES = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|road|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
const QUERY = `[out:json][timeout:90];way["highway"~"^(${CLASSES})$"](${BBOX});out body;>;out skel qt;`;

// Velocidad típica (km/h) en Riberalta por tipo de calle; la tierra baja la velocidad.
const SPEED = {
  motorway: 50, trunk: 45, primary: 38, secondary: 34, tertiary: 30,
  motorway_link: 35, trunk_link: 35, primary_link: 30, secondary_link: 28, tertiary_link: 26,
  unclassified: 24, road: 22, residential: 22, living_street: 12, service: 14, track: 14,
};
const PAVED = new Set(['asphalt', 'concrete', 'paved', 'paving_stones', 'sett', 'concrete:plates', 'chipseal']);
const SLOW = new Set(['sand', 'mud', 'dirt', 'earth', 'grass', 'ground']);

async function overpass() {
  for (let i = 0; i < 4; i++) {
    for (const url of URLS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: QUERY }) });
        if (r.ok) return (await r.json()).elements;
      } catch { /* siguiente */ }
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Overpass no respondió');
}

const fromIdx = process.argv.indexOf('--from');
const elements = fromIdx > 0 ? JSON.parse(fs.readFileSync(process.argv[fromIdx + 1], 'utf8')).elements : await overpass();

const nodePos = new Map();
for (const e of elements) if (e.type === 'node') nodePos.set(e.id, [e.lat, e.lon]);
const ways = elements.filter((e) => e.type === 'way' && e.nodes?.length > 1);

// Solo los nodos que usa alguna calle, con índice corto.
const idx = new Map();
const coords = [];
const names = [''];
const nameIdx = new Map([['', 0]]);
const edges = [];
const useCount = new Map();
for (const w of ways) for (const n of w.nodes) useCount.set(n, (useCount.get(n) || 0) + 1);

const nodeId = (osmId) => {
  if (!idx.has(osmId)) {
    const p = nodePos.get(osmId);
    if (!p) return -1;
    idx.set(osmId, coords.length / 2);
    coords.push(Math.round(p[0] * 1e6), Math.round(p[1] * 1e6));
  }
  return idx.get(osmId);
};

for (const w of ways) {
  const t = w.tags || {};
  if (t.access === 'private' || t.access === 'no' || t.motor_vehicle === 'no') continue;
  let speed = SPEED[t.highway] ?? 18;
  const surf = t.surface || '';
  if (PAVED.has(surf)) speed = Math.round(speed * 1.15);
  else if (SLOW.has(surf)) speed = Math.round(speed * 0.75);
  else if (surf) speed = Math.round(speed * 0.9); // unpaved, compacted, gravel
  const name = (t.name || t.ref || '').trim();
  if (!nameIdx.has(name)) { nameIdx.set(name, names.length); names.push(name); }
  const ni = nameIdx.get(name);
  const ow = t.junction === 'roundabout' || t.oneway === 'yes' || t.oneway === '1' ? 1 : t.oneway === '-1' ? -1 : 0;
  for (let i = 0; i < w.nodes.length - 1; i++) {
    let a = nodeId(w.nodes[i]);
    let b = nodeId(w.nodes[i + 1]);
    if (a < 0 || b < 0 || a === b) continue;
    let o = ow;
    if (o === -1) { [a, b] = [b, a]; o = 1; }
    // [desde, hasta, calle, km/h, sentido único (1) o doble (0)]
    edges.push(a, b, ni, speed, o);
  }
}

const out = {
  v: 1,
  source: '© OpenStreetMap contributors (ODbL)',
  builtAt: new Date().toISOString().slice(0, 10),
  bbox: BBOX.split(',').map(Number),
  coords, // lat*1e6, lng*1e6 intercalados
  names,
  edges, // de 5 en 5
};
const file = path.join(process.cwd(), 'public', 'roads', 'riberalta.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out));
console.log(`Listo: ${coords.length / 2} puntos, ${edges.length / 5} tramos, ${names.length - 1} nombres → ${file} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
