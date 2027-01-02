// Writes the files the app ships with:
//   app/data/places.json   every public school and library in the city, with its neighbourhood and heat rating
//   app/data/areas/*.json  ready-made scenes for a spread of the most heat-vulnerable schools, so the app works without a connection to the city's data
//
//   node pipeline/prebuild.mjs          (add --places to skip the scenes)
import fs from "node:fs";
import { query, loadArea } from "../app/city.js";

const DATA = new URL("../app/data/", import.meta.url), PER_BOROUGH = 6;
const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const clean = s => String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const title = s => clean(s).toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

const [schools, libraries, hvi, ntas] = await Promise.all([
  query("a3nt-yts4", { limit: 5000 }), query("feuq-due4", { limit: 1000 }), query("4mhf-duep", { limit: 500 }),
  query("9nt8-h7nd", { select: "ntaname,the_geom", limit: 500 }),
]);
const heat = Object.fromEntries(hvi.map(r => [r.zcta20, +r.hvi]));
const inside = (x, y, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [d, e] = ring[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
const hood = (x, y) => ntas.find(n => n.the_geom.coordinates.some(p => inside(x, y, p[0])))?.ntaname || "";
const seen = new Set(), places = [];
const add = (id, name, kind, address, boro, zip, [lon, lat], bin) => {
  if (!(lat > 40) || seen.has(id)) return; seen.add(id);
  places.push({ id, name, kind, address, borough: BORO[boro] || "", zip, lat: +lat.toFixed(6), lon: +lon.toFixed(6), hood: hood(lon, lat), heat: heat[zip] || 0, bin: +bin || 0 });
};
for (const s of schools) add("s" + s.loc_code, clean(s.loc_name), "school", title(s.address), +s.boronum, s.zip, s.the_geom?.coordinates || [], s.bin);
for (const l of libraries) add("l" + l.bin + l.name, clean(l.name).replace(/( Library| Branch)*$/, "") + " Library", "library", `${clean(l.housenum)} ${title(l.streetname)}`, +l.borocode, l.zip, l.the_geom?.coordinates || [], l.bin);

// a spread of the hottest elementary schools: highest heat rating first, kept apart from each other
const areas = [];
for (const b of BORO.slice(1)) {
  const pool = places.filter(p => p.kind === "school" && p.borough === b && /^P\.S\./.test(p.name)).sort((p, q) => q.heat - p.heat || p.id.localeCompare(q.id));
  const mine = b === "Brooklyn" ? [places.find(p => p.id === "sK109")] : [];
  for (let gap = 0.03; mine.length < PER_BOROUGH && gap > 0.005; gap *= 0.8) for (const p of pool) if (mine.length < PER_BOROUGH && mine.every(m => Math.hypot(m.lat - p.lat, m.lon - p.lon) > gap)) mine.push(p);
  areas.push(...mine);
}
for (const p of areas) p.ready = 1;
fs.writeFileSync(new URL("places.json", DATA), "[\n" + places.map(p => JSON.stringify(p)).join(",\n") + "\n]");
console.log(places.length, "places,", areas.length, "ready-made areas");

if (!process.argv.includes("--places")) {
  const allo = JSON.parse(fs.readFileSync(new URL("allometry.json", DATA)));
  fs.mkdirSync(new URL("areas/", DATA), { recursive: true });
  const todo = areas.slice();
  await Promise.all([1, 2, 3, 4].map(async () => { for (let p; (p = todo.shift());) {
    for (let go = 1; ; go++) try { const { ready, ...place } = p, s = await loadArea(place, allo), text = JSON.stringify(s); fs.writeFileSync(new URL(`areas/${p.id}.json`, DATA), text); console.log(p.id, p.name, "|", p.hood, "heat", p.heat, "|", s.buildings.length, "buildings", s.trees.length, "trees", s.spaces.length, "empty spots", (text.length / 1e6).toFixed(2), "MB"); break; }
      catch (e) { if (go === 3) throw e; }
  } }));
}
