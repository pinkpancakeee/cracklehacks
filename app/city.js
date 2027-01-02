// Turns New York City open data into the small scene that the map and the shadow engine use.
// Works for any point in the five boroughs. The browser calls it live; pipeline/prebuild.mjs calls it ahead of time.
// Scene units are decimetres east (x) and north (y) of the chosen place.

const HOST = "https://data.cityofnewyork.us/resource/";
const FT = 0.3048, KY = 111132;
const WALK_LINE = 2.2;                  // metres from the curb to where people walk, just past the tree beds
const MIN_SPACING = 20 * FT;            // Parks standard: trees 20 to 30 ft apart
export const REACH = 740, HOME_RADIUS = 600;   // metres of map, and how far away a walk can start

const clean = s => String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const title = s => clean(s).toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const dm = v => Math.round(v * 10);

export async function query(dataset, params, signal) {
  const r = await fetch(`${HOST}${dataset}.json?${new URLSearchParams(Object.entries(params).map(([k, v]) => ["$" + k, v]))}`, { signal });
  if (!r.ok) throw new Error(`The city's data site answered ${r.status}`);
  return r.json();
}

/** Short form of a street name, so "1001 EAST 45th STREET" and "E  45 ST" can be matched. */
const SHORT = { EAST: "E", WEST: "W", NORTH: "N", SOUTH: "S", STREET: "ST", AVENUE: "AVE", ROAD: "RD", BOULEVARD: "BLVD", PLACE: "PL", DRIVE: "DR", PARKWAY: "PKWY", LANE: "LN", COURT: "CT", TERRACE: "TER", SQUARE: "SQ" };
export const streetKey = s => clean(s).toUpperCase().replace(/^\d+[\d-]*\s+(?=\S)/, "").split(" ").map(w => SHORT[w] || w.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1")).join(" ");

/** Addresses from the city's tax lots. Live only. */
export async function findAddress(text, signal) {
  const LONG = Object.fromEntries(Object.entries(SHORT).map(([a, b]) => [b, a])); LONG.AV = "AVENUE";
  const want = clean(text).toUpperCase().replace(/[^A-Z0-9 -]/g, "").split(" ").map((w, i) => i ? LONG[w] || w.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1") : w).join(" ");
  const names = { MN: "Manhattan", BX: "Bronx", BK: "Brooklyn", QN: "Queens", SI: "Staten Island" };
  const rows = await query("64uk-42ks", { select: "address,borough,zipcode,latitude,longitude", where: `upper(address) like '${want}%' and latitude is not null`, limit: 8 }, signal);
  return rows.map(r => ({ name: title(r.address), kind: "address", address: title(r.address), borough: names[r.borough] || "", zip: String(r.zipcode || "").slice(0, 5), lat: +r.latitude, lon: +r.longitude }));
}

/** Download everything around a place and build its scene. `place` needs lat and lon. */
export async function loadArea(place, allometry, onStep = () => {}, signal) {
  const { lat, lon } = place, near = (col, r) => `within_circle(${col},${lat},${lon},${r})`, lim = { limit: 50000 };
  const dLat = REACH / KY, dLon = REACH / (111320 * Math.cos(lat * Math.PI / 180));
  let done = 0;
  const get = (...a) => query(...a, signal).then(r => (onStep(++done / 6), r));
  const [buildings, trees, spaces, streets, lots, hood] = await Promise.all([
    get("5zhs-2jue", { select: "the_geom,height_roof,bin", where: near("the_geom", 760), ...lim }),
    get("hn5i-inap", { select: "location,dbh,tpstructure,tpcondition,genusspecies", where: near("location", 750), ...lim }),
    get("82zj-84is", { select: "objectid,geometry,psstatus,pssite,buildingnumber,streetname,crossstreet1,crossstreet2,communityboard,updateddate", where: near("geometry", 700) + " and psstatus='Empty'", ...lim }),
    get("inkn-q76z", { select: "the_geom,rw_type,streetwidth,full_street_name", where: near("the_geom", 850), ...lim }),
    get("64uk-42ks", { select: "address,unitsres,latitude,longitude,zipcode", where: `latitude between ${lat - dLat} and ${lat + dLat} and longitude between ${lon - dLon} and ${lon + dLon}`, ...lim }),
    get("fwpa-qxaf", { select: "ntaname,boroname", where: near("the_geom", 400), limit: 1 }),
  ]);
  return buildScene(place, { buildings, trees, spaces, streets, lots, hood }, allometry);
}

export function buildScene(place, raw, allo) {
  const KX = 111320 * Math.cos(place.lat * Math.PI / 180);
  const xy = c => [(+c[0] - place.lon) * KX, (+c[1] - place.lat) * KY];
  const { rows: trees, table: species } = treeRows(raw.trees, xy, allo);
  const graph = sidewalks(raw.streets, xy);
  const homes = [];
  for (const l of raw.lots) {
    const units = Math.trunc(+l.unitsres || 0); if (units < 1 || !l.latitude) continue;
    const [x, y] = xy([l.longitude, l.latitude]);
    if (Math.hypot(x, y) <= REACH) homes.push([dm(x), dm(y), units, title(l.address)]);
  }
  const zips = {}; for (const l of raw.lots) if (l.zipcode && Math.hypot(...xy([l.longitude, l.latitude])) < 250) { const z = String(l.zipcode).slice(0, 5); zips[z] = (zips[z] || 0) + 1; }
  const area = { ...place, hood: place.hood || (raw.hood[0]?.ntaname || "").replace(/,(?=\S)/g, ", "), borough: place.borough || raw.hood[0]?.boroname || "", zip: place.zip || Object.entries(zips).sort((a, b) => b[1] - a[1])[0]?.[0] || "" };
  return { area, buildings: footprints(raw.buildings, xy), species, trees, spaces: emptySpots(raw.spaces, trees, xy),
    streets: raw.streets.filter(s => s.rw_type === "1").flatMap(s => s.the_geom.coordinates.map(line => [dm((+s.streetwidth || 30) * FT), title(s.full_street_name), line.flatMap(c => xy(c).map(dm))])),
    nodes: graph.nodes, edges: graph.edges, homes };
}

function footprints(rows, xy) {
  const out = [];
  for (const b of rows) {
    const h = (+b.height_roof || 0) * FT; if (h < 2.2 || !b.the_geom) continue;
    for (const poly of b.the_geom.coordinates) {
      const ring = poly[0].map(xy).slice(0, -1);
      const keep = ring.filter((p, i) => {          // drop points that barely change the outline
        const a = ring.at(i - 1), c = ring[(i + 1) % ring.length];
        return Math.abs((c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0])) > 0.25 * Math.max(1, Math.hypot(a[0] - c[0], a[1] - c[1]));
      });
      if (keep.length > 2) out.push([dm(h), +b.bin || 0, keep.flatMap(p => p.map(dm))]);
    }
  }
  return out;
}

/** Which Queens-measured growth equation fits this species, and how close the match is. */
export function speciesKey(name, allo) {
  const words = name.split(" - ")[0].split(" ").filter(w => !w.includes("'"));
  const binomial = words.slice(0, words.length > 2 && words[1] === "x" ? 3 : 2).join(" ");
  for (const [k, v] of Object.entries(allo.species)) if (v.latin === binomial || v.latin === words[0]) return [k, "species"];
  return words[0] in allo.genus ? [allo.genus[words[0]], "genus"] : ["POOL", "average"];
}

function treeRows(raw, xy, allo) {
  const names = new Map(), rows = [];
  for (const t of raw) {
    if (t.tpstructure !== "Full" || t.tpcondition === "Dead" || !+t.dbh || !t.location) continue;
    const name = clean(t.genusspecies) || "Unknown"; if (!names.has(name)) names.set(name, names.size);
    rows.push([...xy(t.location.coordinates).map(dm), Math.min(60, Math.max(1, Math.round(+t.dbh))), names.get(name)]);
  }
  const table = [...names.keys()].map(n => { const [latin, common] = n.split(" - "); return [latin, common || latin, ...speciesKey(n, allo)]; });
  return { rows, table };
}

function emptySpots(raw, trees, xy) {
  const out = [], taken = [], gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (const s of raw) {
    if (s.psstatus !== "Empty" || s.pssite !== "Street" || !s.geometry) continue;
    const p = xy(s.geometry.coordinates);
    if (trees.some(t => gap(p, [t[0] / 10, t[1] / 10]) < MIN_SPACING) || taken.some(q => gap(p, q) < 2)) continue;
    taken.push(p);
    out.push({ id: +s.objectid, x: dm(p[0]), y: dm(p[1]), addr: clean(`${clean(s.buildingnumber)} ${title(s.streetname)}`), cross: [s.crossstreet1, s.crossstreet2].map(title).filter(Boolean).join(" and "), cb: Math.trunc(+s.communityboard || 0), updated: (s.updateddate || "").slice(0, 10) });
  }
  return out;
}

/** Street centerlines become two sidewalks each, joined at corners and crosswalks. */
function sidewalks(raw, xy) {
  const ids = new Map(), pos = [], segs = [], mod = a => (a % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const node = p => { const k = p.map(v => v.toFixed(1)).join(); if (!ids.has(k)) { ids.set(k, pos.length); pos.push(p); } return ids.get(k); };
  for (const s of raw) if (s.rw_type === "1") for (const line of s.the_geom.coordinates) {
    const pts = line.map(xy); segs.push({ a: node(pts[0]), b: node(pts.at(-1)), pts, o: (+s.streetwidth || 30) * FT / 2 + WALK_LINE, name: clean(s.full_street_name) });
  }
  const ends = new Map();
  segs.forEach((s, i) => [[0, s.a, s.pts[0], s.pts[1]], [1, s.b, s.pts.at(-1), s.pts.at(-2)]].forEach(([end, n, p, q]) => { if (!ends.has(n)) ends.set(n, []); ends.get(n).push([Math.atan2(q[1] - p[1], q[0] - p[0]), i, end]); }));
  const corners = [], side = new Map(), links = [], key = (i, end, sgn) => i * 4 + end * 2 + (sgn > 0 ? 1 : 0);
  for (const [n, inc] of ends) {
    inc.sort((a, b) => a[0] - b[0]); const [px, py] = pos[n];
    if (inc.length === 1) {                         // dead end: a corner on each side
      const [ang, i, end] = inc[0], o = segs[i].o;
      for (const sgn of [1, -1]) side.set(key(i, end, sgn), corners.push([px - sgn * Math.sin(ang) * o, py + sgn * Math.cos(ang) * o]) - 1);
      links.push([corners.length - 2, corners.length - 1]); continue;
    }
    inc.forEach(([ang, i, end], j) => {
      const [ang2, i2, end2] = inc[(j + 1) % inc.length], o1 = segs[i].o, o2 = segs[i2].o, gap = mod(ang2 - ang); let c;
      if (Math.abs(Math.sin(gap)) > 0.25) {         // where this street's left edge meets the next one's right edge
        const t = Math.max(-25, Math.min(25, (o2 + o1 * Math.cos(gap)) / Math.sin(gap)));
        c = [px + Math.cos(ang) * t - Math.sin(ang) * o1, py + Math.sin(ang) * t + Math.cos(ang) * o1];
      } else { const m = ang + gap / 2, o = (o1 + o2) / 2; c = [px + Math.cos(m) * o, py + Math.sin(m) * o]; }
      const id = corners.push(c) - 1; side.set(key(i, end, 1), id); side.set(key(i2, end2, -1), id);
    });
    if (inc.length > 2) for (const [, i, end] of inc) links.push([side.get(key(i, end, 1)), side.get(key(i, end, -1))]);
  }
  const edges = [];
  segs.forEach((s, i) => { for (const sgn of [1, -1]) {
    const a = side.get(key(i, 0, sgn)), b = side.get(key(i, 1, -sgn)), mid = [];
    for (let k = 1; k < s.pts.length - 1; k++) { const d = Math.atan2(s.pts[k + 1][1] - s.pts[k - 1][1], s.pts[k + 1][0] - s.pts[k - 1][0]); mid.push([s.pts[k][0] - sgn * Math.sin(d) * s.o, s.pts[k][1] + sgn * Math.cos(d) * s.o]); }
    edges.push([a, b, 0, s.name, [corners[a], ...mid, corners[b]].flatMap(p => p.map(dm))]);
  } });
  for (const [a, b] of links) edges.push([a, b, 1, "crossing", [corners[a], corners[b]].flatMap(p => p.map(dm))]);
  return { nodes: corners.map(p => p.map(dm)), edges };
}
