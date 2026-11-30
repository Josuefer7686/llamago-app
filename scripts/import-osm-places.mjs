/**
 * Descarga de OpenStreetMap (gratis, licencia ODbL) todos los locales con nombre y las calles de Riberalta
 * y los guarda en public/places-osm.json para el buscador de la app.
 *   node scripts/import-osm-places.mjs
 *   node scripts/import-osm-places.mjs --from locales.json calles.json   (respuestas de Overpass ya descargadas)
 * Vuelve a correrlo cuando alguien agregue locales al mapa de OpenStreetMap.
 */
import fs from 'node:fs';

const BBOX = '-11.06,-66.13,-10.95,-66.02'; // Riberalta (sur, oeste, norte, este)
const URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(q) {
  for (let i = 0; i < 6; i++) {
    for (const url of URLS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'LlamaGO-import/1.0' }, body: new URLSearchParams({ data: q }) });
        if (r.ok) return (await r.json()).elements;
      } catch { /* probar el otro */ }
    }
    await new Promise((res) => setTimeout(res, 5000 * (i + 1)));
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

const from = process.argv.indexOf('--from');
const readLocal = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).elements;
const pois = from > 0 ? readLocal(process.argv[from + 1]) : await overpass(`[out:json][timeout:60];nwr["name"](${BBOX})["highway"!~"."];out center tags;`);
const streets = from > 0 ? readLocal(process.argv[from + 2]) : await overpass(`[out:json][timeout:60];way["highway"]["name"](${BBOX});out center tags;`);

const out = [];
const seen = new Set();
for (const e of pois) {
  const k = kindOf(e.tags);
  if (!k || e.tags.name.trim().toLowerCase() === 'riberalta') continue;
  const [lat, lng] = pos(e);
  const key = `${e.tags.name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  out.push({ n: e.tags.name.trim(), c: k[0], k: k[1], lat: r5(lat), lng: r5(lng), r: k[1] === 'Barrio' || k[1] === 'Comunidad' || k[1] === 'Zona' ? 2 : 1 });
}
// Calles: un punto por nombre (el tramo del medio)
const byName = new Map();
for (const e of streets) { const n = e.tags.name.trim(); if (!byName.has(n)) byName.set(n, []); byName.get(n).push(pos(e)); }
for (const [n, pts] of byName) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const [lat, lng] = pts[Math.floor(pts.length / 2)];
  out.push({ n, c: 'otro', k: 'Calle', lat: r5(lat), lng: r5(lng), r: 3 });
}
out.sort((a, b) => a.r - b.r || a.n.localeCompare(b.n, 'es'));
fs.writeFileSync('public/places-osm.json', JSON.stringify({ updated: new Date().toISOString().slice(0, 10), source: '© OpenStreetMap', places: out }));
console.log(`Listo: ${out.filter((p) => p.r < 3).length} locales y ${out.filter((p) => p.r === 3).length} calles → public/places-osm.json`);
