/**
 * GPS propio de LlamaGO: calcula la ruta más RÁPIDA por las calles de Riberalta
 * dentro del teléfono (sin Google, sin servidores de pago).
 *
 * - Calles: public/roads/riberalta.json (OpenStreetMap, se arma con scripts/build-road-graph.mjs).
 * - Respeta sentido único y rotondas. Cada calle tiene su velocidad (avenida > calle de tierra > senda).
 * - Algoritmo A* sobre el tiempo de viaje; se "pega" a la calle más cercana (no al nodo) para ser preciso.
 * - Devuelve la línea de la ruta, distancia, tiempo y los pasos ("gira a la derecha en …").
 */

export type LatLng = { lat: number; lng: number };
export type Modifier = 'straight' | 'slight right' | 'right' | 'sharp right' | 'uturn' | 'sharp left' | 'left' | 'slight left';
export type NavStep = {
  type: 'depart' | 'turn' | 'continue' | 'arrive';
  modifier: Modifier;
  name: string;
  /** índice del punto de la ruta donde ocurre la maniobra */
  at: number;
  lat: number;
  lng: number;
};
export type NavRoute = {
  coords: [number, number][];
  /** metros acumulados en cada punto */
  cum: number[];
  /** segundos acumulados en cada punto */
  cumT: number[];
  distanceM: number;
  durationS: number;
  steps: NavStep[];
  /** distancia del punto pedido a la calle (m) en origen y destino */
  snapM: [number, number];
};

type Graph = {
  n: number;
  lat: Float64Array;
  lng: Float64Array;
  // aristas originales (no dirigidas o de un sentido)
  ea: Int32Array; eb: Int32Array; en: Int32Array; ev: Float64Array; eo: Uint8Array; elen: Float64Array;
  names: string[];
  // adyacencia dirigida (CSR)
  head: Int32Array; to: Int32Array; edge: Int32Array; cost: Float64Array;
  degree: Int32Array;
  grid: Map<number, number[]>;
  /** 1 si el tramo está en la red principal (conectada); los pedazos sueltos no sirven para rutear */
  main: Uint8Array;
};

const R = 6371000;
const toRad = Math.PI / 180;
const CELL = 0.002; // ~220 m
const MAX_MS = 17; // m/s, para la heurística (no subestimar → A* sigue siendo óptimo)
const COS_LAT = Math.cos(-11 * toRad);

export function distM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = (bLat - aLat) * toRad;
  const dLng = (bLng - aLng) * toRad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const y = Math.sin((bLng - aLng) * toRad) * Math.cos(bLat * toRad);
  const x = Math.cos(aLat * toRad) * Math.sin(bLat * toRad) - Math.sin(aLat * toRad) * Math.cos(bLat * toRad) * Math.cos((bLng - aLng) * toRad);
  return (Math.atan2(y, x) / toRad + 360) % 360;
}

const cellKey = (cy: number, cx: number) => cy * 100000 + cx;

let graphPromise: Promise<Graph | null> | null = null;

export function loadRoads(): Promise<Graph | null> {
  if (!graphPromise) {
    graphPromise = fetch('/roads/riberalta.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d ? buildGraph(d) : null))
      .catch(() => null);
    graphPromise.then((g) => { if (!g) graphPromise = null; }); // reintenta luego si falló
  }
  return graphPromise;
}

export function buildGraph(d: { coords: number[]; names: string[]; edges: number[] }): Graph {
  const n = d.coords.length / 2;
  const lat = new Float64Array(n);
  const lng = new Float64Array(n);
  for (let i = 0; i < n; i++) { lat[i] = d.coords[2 * i] / 1e6; lng[i] = d.coords[2 * i + 1] / 1e6; }
  const m = d.edges.length / 5;
  const ea = new Int32Array(m), eb = new Int32Array(m), en = new Int32Array(m), ev = new Float64Array(m), eo = new Uint8Array(m), elen = new Float64Array(m);
  const outCount = new Int32Array(n + 1);
  const degree = new Int32Array(n);
  const grid = new Map<number, number[]>();
  for (let e = 0; e < m; e++) {
    const a = d.edges[5 * e], b = d.edges[5 * e + 1];
    ea[e] = a; eb[e] = b; en[e] = d.edges[5 * e + 2]; ev[e] = d.edges[5 * e + 3] / 3.6; eo[e] = d.edges[5 * e + 4];
    elen[e] = distM(lat[a], lng[a], lat[b], lng[b]);
    outCount[a]++;
    if (!eo[e]) outCount[b]++;
    degree[a]++; degree[b]++;
    // índice espacial: el tramo entra en todas las celdas que toca su caja
    const y0 = Math.floor(Math.min(lat[a], lat[b]) / CELL), y1 = Math.floor(Math.max(lat[a], lat[b]) / CELL);
    const x0 = Math.floor(Math.min(lng[a], lng[b]) / CELL), x1 = Math.floor(Math.max(lng[a], lng[b]) / CELL);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = cellKey(y, x);
      const arr = grid.get(k);
      if (arr) arr.push(e); else grid.set(k, [e]);
    }
  }
  // red principal: unión de componentes; los tramos sueltos (mal dibujados en el mapa) se ignoran
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let e = 0; e < m; e++) { const ra = find(ea[e]), rb = find(eb[e]); if (ra !== rb) parent[ra] = rb; }
  const size = new Map<number, number>();
  for (let i = 0; i < n; i++) { const r = find(i); size.set(r, (size.get(r) || 0) + 1); }
  let mainRoot = -1, mainSize = 0;
  for (const [r, c] of size) if (c > mainSize) { mainSize = c; mainRoot = r; }
  const main = new Uint8Array(m);
  for (let e = 0; e < m; e++) main[e] = find(ea[e]) === mainRoot ? 1 : 0;

  const head = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) head[i + 1] = head[i] + outCount[i];
  const fill = head.slice(0, n);
  const total = head[n];
  const to = new Int32Array(total), edge = new Int32Array(total), cost = new Float64Array(total);
  for (let e = 0; e < m; e++) {
    const t = elen[e] / ev[e];
    let k = fill[ea[e]]++; to[k] = eb[e]; edge[k] = e; cost[k] = t;
    if (!eo[e]) { k = fill[eb[e]]++; to[k] = ea[e]; edge[k] = e; cost[k] = t; }
  }
  return { n, lat, lng, ea, eb, en, ev, eo, elen, names: d.names, head, to, edge, cost, degree, grid, main };
}

type Snap = { e: number; t: number; d: number; lat: number; lng: number };

function snap(g: Graph, p: LatLng): Snap | null {
  const cy = Math.floor(p.lat / CELL), cx = Math.floor(p.lng / CELL);
  let best: Snap | null = null;
  const seen = new Set<number>();
  for (let r = 1; r <= 4 && !best; r++) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      for (const e of g.grid.get(cellKey(y, x)) || []) {
        if (seen.has(e) || !g.main[e]) continue;
        seen.add(e);
        const a = g.ea[e], b = g.eb[e];
        // proyección en plano local (metros)
        const ax = g.lng[a] * COS_LAT, ay = g.lat[a], bx = g.lng[b] * COS_LAT, by = g.lat[b];
        const px = p.lng * COS_LAT, py = p.lat;
        const dx = bx - ax, dy = by - ay;
        const L = dx * dx + dy * dy;
        const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
        const sLat = g.lat[a] + (g.lat[b] - g.lat[a]) * t;
        const sLng = g.lng[a] + (g.lng[b] - g.lng[a]) * t;
        const dd = distM(p.lat, p.lng, sLat, sLng);
        if (!best || dd < best.d) best = { e, t, d: dd, lat: sLat, lng: sLng };
      }
    }
  }
  return best && best.d < 800 ? best : null;
}

/** Montículo binario mínimo simple (prioridad, nodo). */
class Heap {
  private p: number[] = [];
  private v: number[] = [];
  get size() { return this.v.length; }
  push(pri: number, val: number) {
    const p = this.p, v = this.v;
    let i = v.length;
    p.push(pri); v.push(val);
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (p[j] <= pri) break;
      p[i] = p[j]; v[i] = v[j]; i = j;
    }
    p[i] = pri; v[i] = val;
  }
  pop(): number {
    const p = this.p, v = this.v;
    const top = v[0];
    const lp = p.pop()!, lv = v.pop()!;
    if (v.length) {
      let i = 0;
      const n = v.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && p[c + 1] < p[c]) c++;
        if (p[c] >= lp) break;
        p[i] = p[c]; v[i] = v[c]; i = c;
      }
      p[i] = lp; v[i] = lv;
    }
    return top;
  }
}

/** Calcula la ruta más rápida. Devuelve null si no hay calles o no hay camino. */
export async function routeOnRoads(from: LatLng, to: LatLng): Promise<NavRoute | null> {
  const g = await loadRoads();
  if (!g) return null;
  return computeRoute(g, from, to);
}

export function computeRoute(g: Graph, from: LatLng, to: LatLng): NavRoute | null {
  const s = snap(g, from);
  const t = snap(g, to);
  if (!s || !t) return null;

  const coords: [number, number][] = [];
  const timesSeg: number[] = []; // segundos de cada tramo coords[i]→coords[i+1]
  const nameSeg: string[] = [];

  const sameEdgeForward = s.e === t.e && (t.t >= s.t || !g.eo[s.e]);
  if (sameEdgeForward) {
    // mismo tramo: ir directo
    coords.push([s.lat, s.lng], [t.lat, t.lng]);
    timesSeg.push(Math.abs(t.t - s.t) * g.elen[s.e] / g.ev[s.e]);
    nameSeg.push(g.names[g.en[s.e]]);
  } else {
    const N = g.n;
    const TARGET = N; // nodo virtual destino
    const gScore = new Float64Array(N + 1).fill(Infinity);
    const prev = new Int32Array(N + 1).fill(-1); // nodo anterior (-2 = viene del origen virtual)
    const prevEdge = new Int32Array(N + 1).fill(-1);
    const closed = new Uint8Array(N + 1);
    const heap = new Heap();
    const h = (i: number) => distM(g.lat[i], g.lng[i], t.lat, t.lng) / MAX_MS;

    const se = s.e, sv = g.ev[se], sl = g.elen[se];
    // salir del punto hacia b (siempre permitido) o hacia a (solo doble sentido)
    const startTo = (node: number, c: number) => {
      if (c < gScore[node]) { gScore[node] = c; prev[node] = -2; prevEdge[node] = se; heap.push(c + h(node), node); }
    };
    startTo(g.eb[se], (1 - s.t) * sl / sv);
    if (!g.eo[se]) startTo(g.ea[se], s.t * sl / sv);

    const te = t.e, tv = g.ev[te], tl = g.elen[te];
    const ta = g.ea[te], tb = g.eb[te];
    const endFromA = t.t * tl / tv; // de a hacia el punto (dirección permitida siempre)
    const endFromB = g.eo[te] ? Infinity : (1 - t.t) * tl / tv;

    while (heap.size) {
      const u = heap.pop();
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === TARGET) break;
      const gu = gScore[u];
      if (u === ta && gu + endFromA < gScore[TARGET]) { gScore[TARGET] = gu + endFromA; prev[TARGET] = u; prevEdge[TARGET] = te; heap.push(gScore[TARGET], TARGET); }
      if (u === tb && gu + endFromB < gScore[TARGET]) { gScore[TARGET] = gu + endFromB; prev[TARGET] = u; prevEdge[TARGET] = te; heap.push(gScore[TARGET], TARGET); }
      for (let k = g.head[u]; k < g.head[u + 1]; k++) {
        const v = g.to[k];
        if (closed[v]) continue;
        const c = gu + g.cost[k];
        if (c < gScore[v]) { gScore[v] = c; prev[v] = u; prevEdge[v] = g.edge[k]; heap.push(c + h(v), v); }
      }
    }
    if (!Number.isFinite(gScore[TARGET])) return null;

    // reconstruir: TARGET ← nodo ← … ← primer nodo ← origen
    const nodes: number[] = [];
    const edgesUsed: number[] = [];
    let cur = prev[TARGET];
    edgesUsed.push(prevEdge[TARGET]);
    while (cur >= 0) {
      nodes.push(cur);
      edgesUsed.push(prevEdge[cur]);
      cur = prev[cur];
    }
    nodes.reverse();
    edgesUsed.reverse(); // [tramo de origen, tramos intermedios…, tramo de destino]

    coords.push([s.lat, s.lng]);
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const e = edgesUsed[i];
      const [pLat, pLng] = coords[coords.length - 1];
      const d = distM(pLat, pLng, g.lat[nd], g.lng[nd]);
      timesSeg.push(d / g.ev[e]);
      nameSeg.push(g.names[g.en[e]]);
      coords.push([g.lat[nd], g.lng[nd]]);
    }
    const lastE = edgesUsed[edgesUsed.length - 1];
    const [pLat, pLng] = coords[coords.length - 1];
    timesSeg.push(distM(pLat, pLng, t.lat, t.lng) / g.ev[lastE]);
    nameSeg.push(g.names[g.en[lastE]]);
    coords.push([t.lat, t.lng]);
  }

  // punto exacto pedido al final (la puerta), si está separado de la calle
  const cum = [0];
  const cumT = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + distM(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]));
    cumT.push(cumT[i - 1] + (timesSeg[i - 1] || 0));
  }
  // quitar puntos repetidos (distancia 0) que confunden los giros
  const steps = buildSteps(g, coords, cum, nameSeg);
  return {
    coords,
    cum,
    cumT,
    distanceM: cum[cum.length - 1],
    durationS: cumT[cumT.length - 1],
    steps,
    snapM: [s.d, t.d],
  };
}

function modifierFor(delta: number): Modifier {
  const a = Math.abs(delta);
  const side = delta > 0 ? 'right' : 'left';
  if (a < 28) return 'straight';
  if (a < 60) return `slight ${side}` as Modifier;
  if (a < 135) return side as Modifier;
  if (a < 165) return `sharp ${side}` as Modifier;
  return 'uturn';
}

/** Rumbo usando unos ~15 m antes/después del punto i (evita ruido de nodos muy juntos). */
function headingAround(coords: [number, number][], cum: number[], i: number, dir: -1 | 1): number {
  let j = i;
  while (j + dir >= 0 && j + dir < coords.length && Math.abs(cum[j + dir] - cum[i]) < 15) j += dir;
  if (j + dir >= 0 && j + dir < coords.length && j === i) j += dir;
  const k = j === i ? i + dir : j;
  if (k < 0 || k >= coords.length) return NaN;
  return dir === 1 ? bearing(coords[i][0], coords[i][1], coords[k][0], coords[k][1]) : bearing(coords[k][0], coords[k][1], coords[i][0], coords[i][1]);
}

function buildSteps(g: Graph, coords: [number, number][], cum: number[], nameSeg: string[]): NavStep[] {
  const steps: NavStep[] = [{ type: 'depart', modifier: 'straight', name: nameSeg[0] || '', at: 0, lat: coords[0][0], lng: coords[0][1] }];
  let lastAt = 0;
  for (let i = 1; i < coords.length - 1; i++) {
    const inB = headingAround(coords, cum, i, -1);
    const outB = headingAround(coords, cum, i, 1);
    if (Number.isNaN(inB) || Number.isNaN(outB)) continue;
    let delta = outB - inB;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    const mod = modifierFor(delta);
    const nameIn = nameSeg[i - 1] || '';
    const nameOut = nameSeg[i] || '';
    const nameChanged = nameIn !== nameOut && !!nameOut;
    // ¿es un cruce de verdad? (si el punto es solo una curva de la misma calle, no se anuncia salvo giro fuerte)
    const isTurn = mod !== 'straight' && (nameChanged || Math.abs(delta) >= 55);
    const isContinue = mod === 'straight' && nameChanged && !!nameIn;
    if (!isTurn && !isContinue) continue;
    if (cum[i] - cum[lastAt] < 12 && steps.length > 1) {
      // dos maniobras pegadas: quedarse con la última (la que importa)
      steps[steps.length - 1] = { type: isTurn ? 'turn' : 'continue', modifier: mod, name: nameOut, at: i, lat: coords[i][0], lng: coords[i][1] };
      lastAt = i;
      continue;
    }
    steps.push({ type: isTurn ? 'turn' : 'continue', modifier: mod, name: nameOut, at: i, lat: coords[i][0], lng: coords[i][1] });
    lastAt = i;
  }
  const L = coords.length - 1;
  steps.push({ type: 'arrive', modifier: 'straight', name: '', at: L, lat: coords[L][0], lng: coords[L][1] });
  void g;
  return steps;
}

/** Texto en español para un paso. */
export function stepText(s: NavStep, destName?: string): string {
  const en = s.name ? ` en ${s.name}` : '';
  const por = s.name ? ` por ${s.name}` : '';
  switch (s.type) {
    case 'depart': return s.name ? `Sal por ${s.name}` : 'Sal por la calle';
    case 'arrive': return destName ? `Llegaste a ${destName}` : 'Llegaste a tu destino';
    case 'continue': return `Sigue recto${por}`;
    default:
      switch (s.modifier) {
        case 'right': return `Gira a la derecha${en}`;
        case 'left': return `Gira a la izquierda${en}`;
        case 'slight right': return `Mantente a la derecha${en}`;
        case 'slight left': return `Mantente a la izquierda${en}`;
        case 'sharp right': return `Gira bien cerrado a la derecha${en}`;
        case 'sharp left': return `Gira bien cerrado a la izquierda${en}`;
        case 'uturn': return `Da la vuelta${en}`;
        default: return `Sigue recto${por}`;
      }
  }
}

/** Dónde está el conductor sobre la ruta: metros recorridos y distancia a la línea. */
export function locateOnRoute(r: NavRoute, p: LatLng, hint = 0): { along: number; off: number; idx: number } {
  let best = { along: 0, off: Infinity, idx: 0 };
  // buscar cerca de la última posición conocida (y un poco atrás) para no "saltar" a otra parte de la ruta
  const from = Math.max(0, hint - 3);
  const to = Math.min(r.coords.length - 1, hint + 60);
  const scan = (a: number, b: number) => {
    for (let i = a; i < b; i++) {
      const [aLat, aLng] = r.coords[i];
      const [bLat, bLng] = r.coords[i + 1];
      const ax = aLng * COS_LAT, bx = bLng * COS_LAT, px = p.lng * COS_LAT;
      const dx = bx - ax, dy = bLat - aLat;
      const L = dx * dx + dy * dy;
      const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (p.lat - aLat) * dy) / L)) : 0;
      const sLat = aLat + (bLat - aLat) * t, sLng = aLng + (bLng - aLng) * t;
      const d = distM(p.lat, p.lng, sLat, sLng);
      if (d < best.off) best = { along: r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t, off: d, idx: i };
    }
  };
  scan(from, to);
  if (best.off > 60) scan(0, r.coords.length - 1); // perdido: buscar en toda la ruta
  return best;
}

/** Segundos que faltan desde "along" metros recorridos. */
export function remainingSeconds(r: NavRoute, along: number, idx: number): number {
  const i = Math.min(idx, r.coords.length - 2);
  const segLen = r.cum[i + 1] - r.cum[i] || 1;
  const frac = Math.max(0, Math.min(1, (along - r.cum[i]) / segLen));
  const tHere = r.cumT[i] + (r.cumT[i + 1] - r.cumT[i]) * frac;
  return Math.max(0, r.durationS - tHere);
}
