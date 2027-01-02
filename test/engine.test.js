import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Shade, Allometry, PALETTE, sunAt, edt, EYE, THROUGH, PLANT_CM, randomHours } from "../app/engine.js";
import { Why, speciesNode } from "../app/why.js";
import { Ask } from "../app/ask.js";

const read = f => JSON.parse(fs.readFileSync(new URL("../app/data/" + f, import.meta.url)));
const scene = read("areas/sK109.json"), allometry = read("allometry.json"), shade = new Shade(scene, allometry), { lat, lon } = scene.area, deg = 180 / Math.PI;
const sun = sunAt(edt(6, 15, 15), lat, lon);

test("the sun is where the geometry says it must be", () => {
  let best = { alt: -1 }; for (let h = 11; h < 15; h += 1 / 60) { const s = sunAt(edt(6, 21, h), lat, lon); if (s.alt > best.alt) best = { ...s, h }; }
  assert.ok(Math.abs(best.alt * deg - (90 - lat + 23.44)) < 0.1, "noon height on the solstice");
  assert.ok(Math.abs(best.az * deg - 180) < 1, "due south at solar noon");
  assert.ok(Math.abs(best.h - 12.96) < 0.05, "solar noon near 12:58 EDT in Brooklyn");
  const rise = sunAt(edt(3, 20, 7, 2027), lat, lon); assert.ok(Math.abs(rise.az * deg - 90) < 2, "rises due east at the equinox");
});

test("the fast shadows agree with a slow check of every wall and tree", () => {
  const exp = shade.exposure(sun), s = [Math.sin(sun.az) * Math.cos(sun.alt), Math.cos(sun.az) * Math.cos(sun.alt), Math.sin(sun.alt)];
  let wrong = 0, n = 0;
  for (let k = 0; k < shade.N; k += 37) {
    const p = [shade.X[k], shade.Y[k], EYE]; let want = 1;
    for (const [h, , q] of scene.buildings) for (let i = 0; i < q.length && want; i += 2) {
      const j = (i + 2) % q.length, a = [q[i] / 10 - p[0], q[i + 1] / 10 - p[1]], b = [q[j] / 10 - p[0], q[j + 1] / 10 - p[1]];
      // where the sun ray crosses this wall, seen from above
      const ca = a[0] * s[1] - a[1] * s[0], cb = b[0] * s[1] - b[1] * s[0]; if (ca * cb > 0 || ca === cb) continue;
      const u = ca / (ca - cb), x = a[0] + u * (b[0] - a[0]), y = a[1] + u * (b[1] - a[1]), t = (x * s[0] + y * s[1]) / (s[0] ** 2 + s[1] ** 2);
      if (t > 0 && EYE + t * s[2] < h / 10) want = 0;
    }
    if (want) for (const t of shade.trees) {       // does the ray pass through the crown itself?
      const c = shade.crownOf(t, 0), rz = (c.top - c.base) / 2, o = [(p[0] - t.x) / c.r, (p[1] - t.y) / c.r, (p[2] - c.base - rz) / rz], d = [s[0] / c.r, s[1] / c.r, s[2] / rz];
      const A = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, B = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], C = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1;
      if (B * B - A * C > 0) want *= THROUGH;
    }
    n++; if (Math.abs(want - exp[k]) > 1e-4) wrong++;
  }
  assert.ok(n > 500); assert.ok(wrong / n < 0.005, `${wrong} of ${n} differ`);
});

test("trees only ever grow, and stay a sensible size", () => {
  const a = new Allometry(allometry);
  for (const p of PALETTE) { let last = 0; for (let y = 0; y <= 40; y += 5) { const c = a.crown(p.key, a.grow(p.key, PLANT_CM, y)); assert.ok(c.r >= last && c.top > c.base && c.top < 30 && c.r < 12); last = c.r; } }
});

test("the picker uses real empty spots, keeps its distance, and its savings add up", () => {
  const list = shade.plant(25, { suns: [sun], years: 20, palette: PALETTE });
  assert.equal(list.length, 25); assert.equal(new Set(list.map(t => t.site.id)).size, 25);
  for (const a of list) {
    for (const b of list) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 6.1);
    for (const t of shade.trees) assert.ok(Math.hypot(a.x - t.x, a.y - t.y) > 6);
  }
  const before = shade.score(shade.exposure(sun, 20)).hours, after = shade.score(shade.exposure(sun, 20, list)).hours, claimed = list.reduce((s, t) => s + t.savedMinutes, 0) / 60;
  assert.ok(Math.abs(before - after - claimed) < 0.05, `${before - after} vs ${claimed}`);
  assert.ok(after < randomHours(shade, 25, sun, 20), "beats random spots");
});

test("no species we add goes past 10% of local trees", () => {
  const list = shade.plant(50, { suns: [sun], years: 20, palette: PALETTE });
  for (const p of PALETTE) { const mine = list.filter(t => t.key === p.key).length; if (mine) assert.ok((shade.speciesCount(p.latin) + mine) / (shade.trees.length + 50) <= 0.1); }
  assert.ok(!list.some(t => t.key === "PLAC"), "London planetree is already over the limit");
});

test("every ready-made place opens, and its destination can be moved", () => {
  const places = read("places.json"), ready = places.filter(p => p.ready); assert.equal(ready.length, 30);
  for (const b of ["Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"]) assert.equal(ready.filter(p => p.borough === b).length, 6);
  for (const p of places) assert.ok(p.name && p.lat > 40.4 && p.lat < 41 && p.lon > -74.3 && p.lon < -73.6, p.id);
  for (const p of ready) {
    const s = new Shade(read(`areas/${p.id}.json`), allometry), share = s.score(s.exposure(sun)).share; assert.ok(s.units > 0 && share > 0.1 && share < 0.95, p.name);
    const first = s.homes[0].addr, n = s.units; s.setDestination(120, 60, ""); assert.ok(s.units > 0, p.name); s.setDestination(0, 0, s.scene.area.address); assert.equal(s.units, n); assert.equal(s.homes[0].addr, first);
  }
});

test("every planted tree and species has a sourced answer in the Graphify graph", () => {
  const why = new Why(read("graph.json")); why.join(shade);
  for (const t of shade.plant(50, { suns: [sun], years: 20, palette: PALETTE })) {
    const facts = why.forTree(t); assert.ok(facts.some(l => l.relation === "recorded_as" && l.fact.includes(t.site.id)));
    for (const l of facts) assert.ok(l.fact && l.source_url.startsWith("https://") && ["EXTRACTED", "INFERRED"].includes(l.confidence));
  }
  for (const p of PALETTE) assert.ok(why.forSpecies(speciesNode(p.latin)).links.length, p.latin);
  assert.equal(why.forSpecies(speciesNode("Pyrus calleryana")).allowed, false);
});

test("questions get the right facts, a joined-up path, or an honest no", () => {
  const why = new Why(read("graph.json")); why.join(shade); const ask = new Ask(why), say = (q, here) => { const a = ask.answer(q, here); return { ...a, text: a.facts.map(l => l.fact).join(" "), way: ask.stops(a.path).map(id => ask.label(id)).join(" > ") }; };
  for (const [q, want] of [["How far from a stop sign?", /30 ft from a stop sign/], ["Can I request a tree?", /no longer takes requests/], ["Why not a Callery pear?", /not on the Parks/], ["when should i water", /15 to 20 gallons/], ["Is dog pee bad for trees?", /dog waste/], ["Who picks the species?", /Foresters pick/]]) { const a = say(q); assert.match(a.text, want, q); assert.ok(a.facts.length <= 8); }
  assert.match(say("Which trees can take road salt?").text, /ginkgo.*honeylocust.*red oak.*linden/);
  assert.equal(say("Is ginkgo ok under power lines?").way, "Ginkgo > Large trees > Overhead wires");
  assert.match(say("When will trees come here?", ["place_sK109"]).way, /^P\.S\. 109 > Zip code 11203 > Heat vulnerability 5 of 5 > Most/);
  assert.match(say("Does willow oak handle salt?").lead, /nothing that links Willow oak/);
  assert.equal(say("Who won the world cup?").facts.length, 0);
  for (const l of ask.links) assert.ok(l.fact && l.source_url.startsWith("https://"), l.fact);
});
