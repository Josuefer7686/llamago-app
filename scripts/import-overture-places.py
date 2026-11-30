"""
Suma a public/places-osm.json los locales de Overture Maps (datos abiertos de Meta, Microsoft y Amazon;
licencia CDLA-Permissive 2.0 / ODbL). Correr DESPUÉS de scripts/import-osm-places.mjs.

  python3 -m venv /tmp/ovt && /tmp/ovt/bin/pip install duckdb
  /tmp/ovt/bin/python scripts/import-overture-places.py 2026-11-18.0      # release de https://stac.overturemaps.org/catalog.json
"""
import json, math, sys, unicodedata
import duckdb

REL = sys.argv[1] if len(sys.argv) > 1 else '2026-11-18.0'
OUT = 'public/places-osm.json'
MIN_CONF = 0.4

# basic_category → (categoría del buscador, texto en español)
CAT = {
  'restaurant': ('otro', 'Restaurante'), 'casual_eatery': ('otro', 'Comida'), 'cafe': ('otro', 'Café'), 'bakery': ('mercado', 'Panadería'),
  'bar': ('otro', 'Bar'), 'dance_club': ('otro', 'Discoteca'), 'music_venue': ('otro', 'Local de música'),
  'hotel': ('hotel', 'Hotel'), 'lodging': ('hotel', 'Alojamiento'),
  'christian_place_of_worship': ('otro', 'Iglesia'), 'place_of_worship': ('otro', 'Iglesia'),
  'fashion_and_apparel_store': ('mercado', 'Tienda de ropa'), 'food_and_beverage_store': ('mercado', 'Tienda de comida'),
  'hardware_home_and_garden_store': ('mercado', 'Ferretería'), 'electronics_store': ('mercado', 'Electrónica'),
  'shopping_mall': ('mercado', 'Centro comercial'), 'shopping': ('mercado', 'Tienda'), 'grocery_store': ('mercado', 'Tienda'),
  'supermarket': ('mercado', 'Supermercado'), 'convenience_store': ('mercado', 'Tienda'),
  'place_of_learning': ('educacion', 'Colegio'), 'education': ('educacion', 'Educación'), 'college_university': ('educacion', 'Universidad'), 'school': ('educacion', 'Colegio'),
  'hospital': ('salud', 'Hospital'), 'dental_clinic': ('salud', 'Dentista'), 'health_care': ('salud', 'Salud'), 'outpatient_care_facility': ('salud', 'Consultorio'),
  'wellness_service': ('salud', 'Bienestar'), 'pharmacy_and_drug_store': ('salud', 'Farmacia'), 'animal_or_pet_service': ('salud', 'Veterinaria'),
  'gym': ('deporte', 'Gimnasio'), 'sport_or_fitness_facility': ('deporte', 'Deporte'),
  'automotive_service': ('servicio', 'Taller'), 'vehicle_dealer': ('servicio', 'Venta de vehículos'),
  'government_office': ('servicio', 'Oficina pública'), 'community_and_government': ('servicio', 'Oficina pública'), 'social_or_community_service': ('servicio', 'Servicio social'),
  'professional_service': ('servicio', 'Oficina'), 'corporate_or_business_office': ('servicio', 'Oficina'), 'real_estate_service': ('servicio', 'Inmobiliaria'),
  'personal_or_beauty_service': ('servicio', 'Peluquería y belleza'), 'event_or_party_service': ('otro', 'Eventos'),
  'building_or_construction_service': ('servicio', 'Construcción'), 'movie_theater': ('otro', 'Cine'),
  'financial_service': ('banco', 'Servicio financiero'), 'bank': ('banco', 'Banco'), 'atm': ('banco', 'Cajero'),
  'bus_station': ('transporte', 'Terminal'), 'airport': ('transporte', 'Aeropuerto'), 'gas_station': ('servicio', 'Surtidor'),
  'park': ('plaza', 'Parque'),
}

def clean(name):
  # 𝗦𝗨𝗣𝗘𝗥 → SUPER, comillas sueltas, espacios
  n = unicodedata.normalize('NFKC', name or '').replace('_', ' ').replace('"', '').replace('“', '').replace('”', '')
  n = ' '.join(n.split()).strip(' -·,')
  if n.isupper() and len(n) > 4: n = n.title()
  return n[:80]

def fold(s):
  return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn')

def km(a, b):
  return math.hypot((a[0]-b[0]) * 111, (a[1]-b[1]) * 109)

con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';")
rows = con.execute(f"""
  SELECT names.primary, basic_category, confidence, ST_Y(geometry), ST_X(geometry)
  FROM read_parquet('s3://overturemaps-us-west-2/release/{REL}/theme=places/type=place/*', hive_partitioning=1)
  WHERE bbox.xmin BETWEEN -66.13 AND -66.02 AND bbox.ymin BETWEEN -11.06 AND -10.95
""").fetchall()

data = json.load(open(OUT, encoding='utf-8'))
places = [p for p in data['places'] if p.get('src') != 'ovt' and fold(p['n']) != 'riberalta']
existing = [(fold(p['n']), (p['lat'], p['lng'])) for p in places]
added = 0
for name, cat, conf, lat, lng in rows:
  n = clean(name)
  if not n or len(n) < 3 or (conf or 0) < MIN_CONF or fold(n).startswith('riberalta'):
    continue
  c, k = CAT.get(cat or '', ('otro', 'Lugar'))
  f = fold(n)
  # repetido: mismo nombre a menos de 300 m de uno que ya está
  if any(((f == e) and km(pt, (lat, lng)) < 1.5) or ((f in e or e in f) and km(pt, (lat, lng)) < 0.3) for e, pt in existing):
    continue
  existing.append((f, (lat, lng)))
  places.append({'n': n, 'c': c, 'k': k, 'lat': round(lat, 5), 'lng': round(lng, 5), 'r': 1, 'src': 'ovt'})
  added += 1

places.sort(key=lambda p: (p['r'], p['n'].lower()))
data['places'] = places
data['source'] = '© OpenStreetMap · © Overture Maps Foundation'
json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'Listo: {added} locales de Overture sumados · total {len(places)} en {OUT}')
