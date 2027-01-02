// Shade Debt engine: where the sun is, what blocks it, and which trees would fix it.
// No drawing code here, so the same file runs in the browser and in the tests.
// Metres, x = east, y = north, z = up. Angles in radians, azimuth clockwise from north.

import { streetKey, HOME_RADIUS, REACH } from "./city.js";

const RAD = Math.PI / 180;
export const EYE = 1.2;          // height of the point being shaded: a child's chest
export const THROUGH = 0.2;      // share of sun that gets through a leafy crown (EPA: 10 to 30%)
export const SPEED = 1.2;        // walking speed, metres a second
export const BASE_YEAR = 2027;
const STEP = 3;                  // metres between sun checks along a sidewalk

/** Sun direction for a UTC time (ms). Good to about 0.1 degree. */
export function sunAt(ms, lat, lon) {
  const n = ms / 864e5 + 2440587.5 - 2451545;
  const L = (280.46 + 0.9856474 * n) * RAD, g = (357.528 + 0.9856003 * n) * RAD;
  const ecl = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = (23.439 - 4e-7 * n) * RAD;
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(ecl), Math.cos(ecl));
  const dec = Math.asin(Math.sin(tilt) * Math.sin(ecl));
  const hour = (280.46062 + 360.98564737 * n + lon) * RAD - ra;
  const p = lat * RAD;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour));
  const az = Math.atan2(-Math.sin(hour), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(hour));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}

/** New York summer clock time (EDT) to UTC ms. month is 1 to 12, hour may be fractional. */
export const edt = (month, day, hour, year = BASE_YEAR) => Date.UTC(year, month - 1, day, 4) + hour * 36e5;

// ---------- tree sizes, from equations measured on street trees in Queens ----------
function evalEq([form, k], x) {
  const ll = () => Math.log(Math.log(x + 1));
  switch (form) {
    case "lin": return k[0] + k[1] * x;
    case "quad": return k[0] + k[1] * x + k[2] * x * x;
    case "cub": return k[0] + k[1] * x + k[2] * x * x + k[3] * x ** 3;
    case "loglogw1": return Math.exp(k[0] + k[1] * ll() + k[2] / 2);
    case "loglogw2": return Math.exp(k[0] + k[1] * ll() + Math.sqrt(x) * k[2] / 2);
    case "expow1": return Math.exp(k[0] + k[1] * x + k[2] / 2);
  }
  throw new Error("unknown equation " + form);
}

export class Allometry {
  constructor(data) {
    this.sp = data.species;
    this.tables = {};
    for (const key of Object.keys(this.sp)) if (key !== "POOL") this.tables[key] = this.table(key);
    this.tables.POOL = this.table("POOL");
  }
  table(key) {
    const s = this.sp[key], size = [], age = [];
    // size by whole cm of trunk, never shrinking as the trunk grows
    let h = 0, c = 0, ch = 0;
    for (let d = 0; d <= 200; d++) {
      const x = Math.max(1, Math.min(d, s.maxDbh));
      h = Math.max(h, evalEq(s.height, x)); c = Math.max(c, evalEq(s.crown, x)); ch = Math.max(ch, evalEq(s.crownHeight, x));
      size.push([h, c / 2, Math.min(ch, h * 0.9)]);
    }
    // trunk cm by year since planting
    let last = 0;
    for (let a = 0; a <= 150; a++) {
      let d;
      if (key === "POOL") {                       // species with no equation grow like the median one
        const all = Object.values(this.tables).map(t => t.age[a]).sort((p, q) => p - q);
        d = all[all.length >> 1];
      } else d = evalEq(s.growth, s.growth[0].startsWith("log") ? Math.max(a, 1) : a);
      last = Math.max(last, Math.min(d, s.growthMax)); age.push(last);
    }
    return { size, age };
  }
  /** Trunk width in cm after `years` more years. */
  grow(key, cm, years) {
    const { age } = this.tables[key];
    if (!years || cm >= age[150]) return cm;
    let a = 0;
    while (age[a + 1] <= cm) a++;
    if (cm < age[0]) a = 0; else a += (cm - age[a]) / Math.max(1e-6, age[a + 1] - age[a]);
    const b = Math.min(149.999, a + years), i = Math.floor(b);
    return Math.max(cm, age[i] + (age[i + 1] - age[i]) * (b - i));
  }
  /** Crown for a trunk width: r radius, top, base. */
  crown(key, cm) {
    const { size } = this.tables[key], d = Math.min(199.99, cm), i = Math.floor(d), f = d - i;
    const [h, r, ch] = [0, 1, 2].map(j => size[i][j] + (size[i + 1][j] - size[i][j]) * f);
    return { r, top: h, base: Math.max(h - ch, Math.min(2, h * 0.5)) };
  }
}

// ---------- small square-cell lookup ----------
class Grid {
  constructor(size) { this.s = size; this.m = new Map(); }
  key(i, j) { return i * 100003 + j; }
  add(x, y, v) { const k = this.key(Math.floor(x / this.s), Math.floor(y / this.s)); (this.m.get(k) || this.m.set(k, []).get(k)).push(v); }
  get(i, j) { return this.m.get(this.key(i, j)); }
}

export class Shade {
  constructor(scene, allometry) {
    this.scene = scene;
    this.allo = new Allometry(allometry);
    this.trees = scene.trees.map(([x, y, inch, s]) => ({ x: x / 10, y: y / 10, cm: inch * 2.54, key: scene.species[s][2], s }));
    this.nodes = scene.nodes.map(([x, y]) => [x / 10, y / 10]);
    this.edges = scene.edges.map(([a, b, cross, name, p], id) => {
      const pts = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i] / 10, p[i + 1] / 10]);
      let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      return { id, a, b, cross, name, pts, len };
    });
    this.samplePoints();
    this.indexBuildings();
    this.blockCache = new Map();
    this.setDestination(0, 0, scene.area.kind === "area" ? "" : scene.area.address);
  }

  samplePoints() {
    const X = [], Y = [];
    for (const e of this.edges) {
      const n = Math.max(1, Math.round(e.len / STEP));
      e.first = X.length; e.n = n;
      for (let i = 0; i < n; i++) { const [x, y] = along(e, (i + 0.5) / n); X.push(x); Y.push(y); }
    }
    this.X = Float32Array.from(X); this.Y = Float32Array.from(Y); this.N = X.length;
    this.pgrid = new Grid(10);
    for (let i = 0; i < this.N; i++) this.pgrid.add(X[i], Y[i], i);
  }

  indexBuildings() {
    const C = this.cell = 12, g = this.bgrid = new Map(); this.hmax = 0; this.walls = [];
    for (const [h, , p] of this.scene.buildings) {
      const H = h / 10; this.hmax = Math.max(this.hmax, H);
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, w = [p[i] / 10, p[i + 1] / 10, p[j] / 10, p[j + 1] / 10, H], id = this.walls.push(w) - 1;
        const x0 = Math.floor(Math.min(w[0], w[2]) / C), x1 = Math.floor(Math.max(w[0], w[2]) / C), y0 = Math.floor(Math.min(w[1], w[3]) / C), y1 = Math.floor(Math.max(w[1], w[3]) / C);
        for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) {   // every cell the wall could touch, with the tallest wall in it
          const k = a * 100003 + b, c = g.get(k) || g.set(k, { top: 0, ids: [] }).get(k); c.ids.push(id); c.top = Math.max(c.top, H);
        }
      }
    }
  }

  /** Is the sun blocked by a building at (x, y)? Steps cell by cell toward the sun, skipping cells too low to matter. */
  blocked(x, y, sx, sy, tan) {
    const C = this.cell, reach = (this.hmax - EYE) / tan;
    let i = Math.floor(x / C), j = Math.floor(y / C), d = 0;
    const di = Math.sign(sx), dj = Math.sign(sy), tx = di ? C / Math.abs(sx) : Infinity, ty = dj ? C / Math.abs(sy) : Infinity;
    let nx = di ? ((i + (di > 0)) * C - x) / sx : Infinity, ny = dj ? ((j + (dj > 0)) * C - y) / sy : Infinity;
    while (d <= reach) {
      const cell = this.bgrid.get(i * 100003 + j);
      if (cell && cell.top > EYE + d * tan) for (const id of cell.ids) {
        const [x1, y1, x2, y2, H] = this.walls[id], ex = x2 - x1, ey = y2 - y1, det = ex * sy - ey * sx;
        if (Math.abs(det) < 1e-9) continue;
        const qx = x1 - x, qy = y1 - y, dist = (ex * qy - ey * qx) / det, u = (sx * qy - sy * qx) / det;
        if (dist > 0 && u >= 0 && u <= 1 && H > EYE + dist * tan) return true;
      }
      if (nx < ny) { d = nx; nx += tx; i += di; } else { d = ny; ny += ty; j += dj; }
    }
    return false;
  }

  /** Full sun (1) or building shade (0) at every sidewalk point. Kept, because it never changes with the trees. */
  buildingSun(sun) {
    const key = sun.alt.toFixed(4) + "," + sun.az.toFixed(4), hit = this.blockCache.get(key);
    if (hit) return hit;
    const out = new Float32Array(this.N), sx = Math.sin(sun.az), sy = Math.cos(sun.az), tan = Math.tan(sun.alt);
    if (sun.alt > 0.02) for (let i = 0; i < this.N; i++) out[i] = this.blocked(this.X[i], this.Y[i], sx, sy, tan) ? 0 : 1;
    if (this.blockCache.size > 60) this.blockCache.clear();
    this.blockCache.set(key, out);
    return out;
  }

  /** Every sidewalk point under this crown's shadow. An ellipsoid's shadow on flat ground is an ellipse. */
  under(x, y, crown, sun, fn) {
    const sx = Math.sin(sun.az), sy = Math.cos(sun.az), cot = 1 / Math.tan(sun.alt);
    const zc = (crown.base + crown.top) / 2, rz = (crown.top - crown.base) / 2, r = crown.r;
    const d = (zc - EYE) * cot, cx = x - sx * d, cy = y - sy * d, L = Math.hypot(r, rz * cot);
    const i0 = Math.floor((cx - L) / 10), i1 = Math.floor((cx + L) / 10), j0 = Math.floor((cy - L) / 10), j1 = Math.floor((cy + L) / 10);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cell = this.pgrid.get(i, j); if (!cell) continue;
      for (const k of cell) {
        const dx = this.X[k] - cx, dy = this.Y[k] - cy, u = (dx * sx + dy * sy) / L, v = (dx * sy - dy * sx) / r;
        if (u * u + v * v <= 1) fn(k);
      }
    }
  }

  /** Living trees of one species in the map, cultivars included. */
  speciesCount(latin) {
    const stem = latin.replace(/ var\..*/, "");
    return this.trees.filter(t => this.scene.species[t.s][0].startsWith(stem)).length;
  }

  crownOf(tree, years) { return this.allo.crown(tree.key, this.allo.grow(tree.key, tree.cm, years)); }

  /** Share of full sun (0 to 1) at every sidewalk point, `years` from now, with any planted trees. */
  exposure(sun, years = 0, planted = []) {
    const out = Float32Array.from(this.buildingSun(sun));
    if (sun.alt > 0.02) for (const list of [this.trees, planted]) for (const t of list)
      this.under(t.x, t.y, this.crownOf(t, years), sun, k => { out[k] *= THROUGH; });
    return out;
  }

  // ---------- who walks where ----------
  /** Point every walk at (x, y). If a street is given, the entrance is on that street. */
  setDestination(x, y, address = "") {
    this.dest = { x, y };
    this.radius = Math.max(150, Math.min(HOME_RADIUS, REACH - Math.hypot(x, y)));     // homes further out than the map reaches are not counted
    const S = this.scene, adj = this.nodes.map(() => []);
    for (const e of this.edges) { adj[e.a].push([e.b, e]); adj[e.b].push([e.a, e]); }
    const edgeOf = this.edgeOf ||= (() => { const a = new Int32Array(this.N); for (const e of this.edges) a.fill(e.id, e.first, e.first + e.n); return a; })();
    const snap = (x, y, ok = () => true, far = 60) => {            // nearest sidewalk point
      let best = { d: far }; const ci = Math.floor(x / 10), cj = Math.floor(y / 10);
      for (let R = 0; R * 10 - 10 <= best.d; R++) for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== R) continue;
        for (const k of this.pgrid.get(i, j) || []) {
          const e = this.edges[edgeOf[k]]; if (e.cross || !ok(e)) continue;
          const d = Math.hypot(this.X[k] - x, this.Y[k] - y); if (d < best.d) best = { d, e, i: k - e.first };
        }
      }
      return best;
    };
    const street = address && streetKey(address);
    let gate = street ? snap(x, y, e => streetKey(e.name) === street, 150) : {};
    if (!gate.e) gate = snap(x, y, undefined, 200);
    this.gate = gate; this.weight = new Float32Array(this.N); this.homes = []; this.units = 0;
    this.seg = new Float32Array(this.N);
    for (const e of this.edges) for (let i = 0; i < e.n; i++) this.seg[e.first + i] = e.len / e.n;
    if (!gate.e) return;                                            // in the water, or deep inside a park
    const dist = new Float64Array(this.nodes.length).fill(Infinity), via = new Array(this.nodes.length), done = new Set();
    const frac = (gate.i + 0.5) / gate.e.n;
    dist[gate.e.a] = gate.e.len * frac; dist[gate.e.b] = gate.e.len * (1 - frac);
    for (;;) {
      let n = -1; for (let i = 0; i < dist.length; i++) if (!done.has(i) && dist[i] < Infinity && (n < 0 || dist[i] < dist[n])) n = i;
      if (n < 0) break; done.add(n);
      for (const [m, e] of adj[n]) { const d = dist[n] + e.len + (e.cross ? 8 : 0); if (d < dist[m]) { dist[m] = d; via[m] = e; } }   // small cost for crossing
    }
    for (const [hx, hy, units, addr] of S.homes) {
      if (Math.hypot(hx / 10 - x, hy / 10 - y) > this.radius || (hx / 10 === x && hy / 10 === y)) continue;
      const s = snap(hx / 10, hy / 10); if (!s.e) continue;
      const { e, i } = s, f = (i + 0.5) / e.n, pts = [];
      if (e === gate.e) { const st = Math.sign(gate.i - i) || 1; for (let k = i; k !== gate.i + st; k += st) pts.push(e.first + k); }
      else {
        const viaA = dist[e.a] + e.len * f, viaB = dist[e.b] + e.len * (1 - f);
        if (Math.min(viaA, viaB) === Infinity) continue;
        let n = viaA < viaB ? e.a : e.b;
        for (let k = i; k >= 0 && k < e.n; k += viaA < viaB ? -1 : 1) pts.push(e.first + k);
        while (via[n]) { const q = via[n], fwd = q.b === n; for (let k = 0; k < q.n; k++) pts.push(q.first + (fwd ? q.n - 1 - k : k)); n = fwd ? q.a : q.b; }
        if (n === gate.e.a) for (let k = 0; k <= gate.i; k++) pts.push(gate.e.first + k); else for (let k = gate.e.n - 1; k >= gate.i; k--) pts.push(gate.e.first + k);
      }
      for (const k of pts) this.weight[k] += units;
      this.homes.push({ x: hx / 10, y: hy / 10, units, addr, pts });
    }
    this.units = this.homes.reduce((a, h) => a + h.units, 0);
  }

  /** The whole neighbourhood, one walk per home: share of walking done in sun, and total hours of it. */
  score(exp) {
    let sun = 0, all = 0;
    for (let i = 0; i < this.N; i++) { const w = this.weight[i] * this.seg[i]; all += w; sun += w * exp[i]; }
    return { share: all ? sun / all : 0, hours: sun / SPEED / 3600, minutesEach: sun / SPEED / 60 / this.units };
  }
  walk(home, exp) {
    let sun = 0, len = 0;
    for (const k of home.pts) { len += this.seg[k]; sun += this.seg[k] * exp[k]; }
    return { metres: len, share: sun / len, minutes: len / SPEED / 60, sunMinutes: sun / SPEED / 60 };
  }

  // ---------- picking trees ----------
  /**
   * Greedy picker. Tries every empty spot with every allowed species, takes the one that removes the
   * most sun from the most walkers, updates the shade, and repeats.
   * It looks `years` ahead with today's young trees grown up, so it skips walks they will shade anyway.
   */
  plant(count, { suns, years, palette, minGap = 6.1, maxShare = 0.1 }) {
    const state = suns.map(s => ({ sun: s, exp: this.exposure(s, years) }));
    const total = this.trees.length + count, chosen = [];
    const full = {}; for (const p of palette) full[p.key] = this.speciesCount(p.latin);
    const sites = this.scene.spaces.map((s, i) => ({ s, i, x: s.x / 10, y: s.y / 10 }));
    const crowns = Object.fromEntries(palette.map(p => [p.key, this.allo.crown(p.key, this.allo.grow(p.key, PLANT_CM, years))]));
    // remember which points each site and species would shade
    const cover = new Map();
    const covered = (site, key) => {
      const id = site.i + key; let c = cover.get(id);
      if (!c) cover.set(id, c = state.map(({ sun }) => { const a = []; this.under(site.x, site.y, crowns[key], sun, k => { if (this.weight[k]) a.push(k); }); return a; }));
      return c;
    };
    const used = new Set(), mix = {};
    while (chosen.length < count) {
      let best = null;
      for (const site of sites) {
        if (used.has(site.i)) continue;
        for (const p of palette) {
          // keep any one species under 10% of local trees, and mix the new ones
          if ((full[p.key] + 1) / total > maxShare || (mix[p.key] || 0) >= Math.max(2, Math.ceil(count * 0.25))) continue;
          const c = covered(site, p.key); let gain = 0;
          for (let q = 0; q < c.length; q++) for (const k of c[q]) gain += this.weight[k] * this.seg[k] * state[q].exp[k];
          gain *= (1 - THROUGH) / state.length;
          if (gain > 0 && (!best || gain > best.gain)) best = { site, p, gain };
        }
      }
      if (!best) break;
      const { site, p, gain } = best;
      covered(site, p.key).forEach((a, q) => { for (const k of a) state[q].exp[k] *= THROUGH; });
      used.add(site.i); mix[p.key] = (mix[p.key] || 0) + 1; full[p.key]++;
      for (const o of sites) if (Math.hypot(o.x - site.x, o.y - site.y) < minGap) used.add(o.i);
      const passing = covered(site, p.key).flat().reduce((m, k) => Math.max(m, this.weight[k]), 0);
      chosen.push({ x: site.x, y: site.y, cm: PLANT_CM, key: p.key, site: site.s, palette: p, savedMinutes: gain / SPEED / 60, homes: passing, crown: crowns[p.key] });
    }
    return chosen;
  }
}
/** The same number of trees, in empty spots drawn at random from those beside a walked sidewalk, averaged. */
export function randomHours(shade, n, sun, years, draws = 12) {
  let seed = 109; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const near = shade.scene.spaces.filter(s => { for (let k = 0; k < shade.N; k++) if (shade.weight[k] && Math.hypot(shade.X[k] - s.x / 10, shade.Y[k] - s.y / 10) < 6) return true; });
  let sum = 0;
  for (let d = 0; d < draws; d++) {
    const left = near.slice(), list = [];
    while (list.length < n && left.length) { const [s] = left.splice(Math.floor(rnd() * left.length), 1); list.push({ x: s.x / 10, y: s.y / 10, cm: PLANT_CM, key: PALETTE[Math.floor(rnd() * PALETTE.length)].key }); }
    sum += shade.score(shade.exposure(sun, years, list)).hours;
  }
  return sum / draws;
}

export const PLANT_CM = 7.6;     // new street trees go in at about 3 inches across (the most common size in the city's records here)

function along(e, f) {
  let d = e.len * f;
  for (let i = 1; i < e.pts.length; i++) {
    const [x1, y1] = e.pts[i - 1], [x2, y2] = e.pts[i], l = Math.hypot(x2 - x1, y2 - y1);
    if (d <= l || i === e.pts.length - 1) return [x1 + (x2 - x1) * d / (l || 1), y1 + (y2 - y1) * d / (l || 1)];
    d -= l;
  }
}

/** Species we allow: on NYC Parks' 2026 approved list AND measured in Queens, so their size is not a guess. */
export const PALETTE = [
  ["ACRU", "Red maple", "Acer rubrum"], ["GIBI", "Ginkgo", "Ginkgo biloba"], ["GLTR", "Thornless honeylocust", "Gleditsia triacanthos var. inermis"],
  ["LIST", "Sweetgum", "Liquidambar styraciflua"], ["PLAC", "London planetree", "Platanus x acerifolia"], ["QUPA", "Pin oak", "Quercus palustris"],
  ["QUPH", "Willow oak", "Quercus phellos"], ["QURU", "Northern red oak", "Quercus rubra"], ["TITO", "Silver linden", "Tilia tomentosa"],
  ["ULAM", "American elm", "Ulmus americana"], ["ZESE", "Japanese zelkova", "Zelkova serrata"],
].map(([key, common, latin]) => ({ key, common, latin }));
