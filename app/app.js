import * as T from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { loadArea } from "./city.js";
import { Why, speciesNode, BOROUGHS } from "./why.js";
import { setupPlaces, isLive } from "./places.js";
import { setupGraph } from "./graphview.js";
import { Shade, PALETTE, BASE_YEAR, sunAt, edt, randomHours } from "./engine.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const pct = v => Math.round(v * 100) + "%";
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const HORIZON = 20;

const grab = (u, signal) => fetch(u, { signal }).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
const [allometry, places, graph] = await Promise.all(["allometry", "places", "graph"].map(n => grab(`data/${n}.json`)))
  .catch(e => { $("loading").textContent = "The map data did not load. Reload the page to try again."; throw e; });
const why = new Why(graph);
let scene, shade, town;                       // the open area: its data, its shadow engine, its 3D objects
const state = { place: null, hour: 15, date: "6-15", years: 0, count: 25, planted: [], home: null, pick: null, walking: null };

// ---------- 3D world: x east, y up, z south ----------
const renderer = new T.WebGLRenderer({ canvas: $("view"), antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const world = new T.Scene(); world.background = new T.Color("#b9dcf5"); world.fog = new T.Fog("#b9dcf5", 900, 2200);
const camera = new T.PerspectiveCamera(42, 1, 0.5, 4000); camera.position.set(-150, 260, 330);
const orbit = new OrbitControls(camera, $("view"));
Object.assign(orbit, { enableDamping: !still, maxPolarAngle: 1.45, minDistance: 30, maxDistance: 1300 }); orbit.target.set(0, 0, 20);
const sky = new T.HemisphereLight("#a9c8ff", "#8f9bbd", 1.5), sunLight = new T.DirectionalLight("#fff0d2", 3.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096); Object.assign(sunLight.shadow.camera, { left: -780, right: 780, top: 780, bottom: -780, near: 10, far: 3000 });
sunLight.shadow.bias = -0.0006; sunLight.shadow.normalBias = 0.25;
world.add(sky, sunLight, sunLight.target);

const ground = new T.Mesh(new T.CircleGeometry(2600, 64).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: "#cfd2cc" }));
ground.receiveShadow = true; world.add(ground);
let anim = null, flight = null, ribbon, oldTrees, newTrees = null, houses, paint, goal = -1;      // goal: the building people are walking to
const ring = new T.Mesh(new T.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#ffb800", transparent: true })); ring.visible = false; world.add(ring);

/** Clear the old area and build the new one. */
function buildTown() {
  if (town) { town.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); o.dispose?.(); }); world.remove(town); }
  town = new T.Group(); world.add(town);
  addStreets(); addBuildings(); addStreetNames(); ribbon = addRibbon(); oldTrees = forest(shade.trees, ["#6f9c63", "#7da76c", "#628f5b"]);
}
function addStreets() {
  const pos = [];
  for (const [w, , p] of scene.streets) for (let i = 2; i < p.length; i += 2) {
    const [x1, y1, x2, y2] = [p[i - 2], p[i - 1], p[i], p[i + 1]].map(v => v / 10), l = Math.hypot(x2 - x1, y2 - y1) || 1, h = w / 20;
    const nx = -(y2 - y1) / l * h, ny = (x2 - x1) / l * h, ex = (x2 - x1) / l * h, ey = (y2 - y1) / l * h;
    const a = [x1 + nx - ex, y1 + ny - ey], b = [x1 - nx - ex, y1 - ny - ey], c = [x2 - nx + ex, y2 - ny + ey], d = [x2 + nx + ex, y2 + ny + ey];
    for (const q of [a, b, c, a, c, d]) pos.push(q[0], 0.06, -q[1]);
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, new T.MeshLambertMaterial({ color: "#a3a9b4", side: T.DoubleSide })); m.receiveShadow = true; town.add(m);
}
function addBuildings() {
  const pos = [], col = [], plain = new T.Color("#f4f3ef"), brick = new T.Color("#e9ddd3"), green = new T.Color("#008a5e"), gold = new T.Color("#ffc629"), spans = [];
  for (const [h, , p] of scene.buildings) {
    const H = h / 10, from = col.length, pts = []; for (let i = 0; i < p.length; i += 2) pts.push(new T.Vector2(p[i] / 10, p[i + 1] / 10));
    if (T.ShapeUtils.isClockWise(pts)) pts.reverse();
    const c = (p[0] * 7 + p[1]) % 3 ? plain : brick;
    const push = (x, y, z) => { pos.push(x, z, -y); col.push(c.r, c.g, c.b); };
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; for (const [q, z] of [[a, 0], [b, 0], [b, H], [a, 0], [b, H], [a, H]]) push(q.x, q.y, z); });
    for (const t of T.ShapeUtils.triangulateShape(pts, [])) for (const k of t) push(pts[k].x, pts[k].y, H);
    spans.push([from, col.length, c]);
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; town.add(m);
  houses = { mesh: m, at: face => spans.findIndex(([, to]) => face.a * 3 < to) };
  let last = [];
  paint = picked => {                           // the destination is green, and the building someone picked is yellow
    const a = g.attributes.color, fill = (k, c) => { for (let q = spans[k][0]; q < spans[k][1]; q += 3) a.array.set([c.r, c.g, c.b], q); };
    for (const i of last) fill(i, spans[i][2]); last = [goal, picked].filter(i => i >= 0); if (goal >= 0) fill(goal, green); if (picked >= 0) fill(picked, gold); a.needsUpdate = true;
  };
}
/** The building at a point, or the nearest one within 40 m. -1 if there is none. */
function buildingAt(x, y, bin) {
  const known = bin ? scene.buildings.findIndex(b => b[1] === bin) : -1; if (known >= 0) return known;
  let best = -1, bd = 40;
  scene.buildings.forEach(([, , p], i) => {
    let inside = false, d = Infinity;
    for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) {
      const a = p[k] / 10, c = p[k + 1] / 10, e = p[j] / 10, f = p[j + 1] / 10;
      if (c > y !== f > y && x < (e - a) * (y - c) / (f - c) + a) inside = !inside; d = Math.min(d, Math.hypot(a - x, c - y));
    }
    if (inside) d = 0; if (d < bd) { bd = d; best = i; }
  });
  return best;
}
const roof = i => i < 0 ? 4 : scene.buildings[i][0] / 10;
function addStreetNames() {
  const best = {};
  for (const [w, name, p] of scene.streets) {
    const n = p.length, x = (p[0] + p[n - 2]) / 20, y = (p[1] + p[n - 1]) / 20, l = Math.hypot(p[n - 2] - p[0], p[n - 1] - p[1]) / 10, d = Math.hypot(x, y);
    if (l > 50 && (!best[name] || d < best[name].d)) best[name] = { x, y, d, w: w / 10, a: Math.atan2(p[n - 1] - p[1], p[n - 2] - p[0]) };
  }
  for (const [name, s] of Object.entries(best)) {
    const c = el("canvas"); c.width = 512; c.height = 64; const q = c.getContext("2d");
    q.font = "800 50px Overpass, Arial, sans-serif"; q.fillStyle = "#fff"; q.textAlign = "center"; q.fillText(name.replace(/\bE\b/, "E"), 256, 50);
    const t = new T.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace;
    const m = new T.Mesh(new T.PlaneGeometry(56, 7).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    let a = s.a; if (Math.cos(a) < -0.01) a += Math.PI; if (Math.abs(Math.cos(a)) < 0.3 && Math.sin(a) < 0) a += Math.PI;
    m.rotation.y = a; m.position.set(s.x, 0.2, -s.y); town.add(m);
  }
}
/** One flat tile per sidewalk point: colour is sun, width is walkers. */
function addRibbon() {
  const m = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial(), shade.N);
  m.frustumCulled = false; town.add(m); return m;
}
function paintRibbon() {
  const m = ribbon, d = new T.Object3D(), most = shade.weight.reduce((a, b) => Math.max(a, b), 1);
  for (const e of shade.edges) for (let i = 0; i < e.n; i++) {
    const k = e.first + i, a = i ? k - 1 : k, b = i < e.n - 1 ? k + 1 : k;
    const ang = a === b ? Math.atan2(e.pts.at(-1)[1] - e.pts[0][1], e.pts.at(-1)[0] - e.pts[0][0]) : Math.atan2(shade.Y[b] - shade.Y[a], shade.X[b] - shade.X[a]);
    const w = shade.weight[k]; d.position.set(shade.X[k], 0.3, -shade.Y[k]); d.rotation.y = ang;
    d.scale.set(shade.seg[k] * 1.04, 1, w ? 1.3 + 3.4 * Math.sqrt(w / most) : 0.5); d.updateMatrix(); m.setMatrixAt(k, d.matrix); m.setColorAt(k, new T.Color("#fff"));
  }
  m.instanceMatrix.needsUpdate = true;
}
function forest(list, greens) {
  const leaf = new T.IcosahedronGeometry(1, 2), p = leaf.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new T.Vector3().fromBufferAttribute(p, i), n = 1 + 0.07 * Math.sin(v.x * 9 + v.y * 7) * Math.cos(v.z * 8); p.setXYZ(i, v.x * n, v.y * n, v.z * n); }
  leaf.computeVertexNormals();
  const crowns = new T.InstancedMesh(leaf, new T.MeshLambertMaterial({ flatShading: true }), list.length);
  const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.7, 1, 1, 6).translate(0, 0.5, 0), new T.MeshLambertMaterial({ color: "#7a6250" }), list.length);
  list.forEach((t, i) => crowns.setColorAt(i, new T.Color(greens[i % greens.length])));
  for (const m of [crowns, trunks]) { m.castShadow = true; m.receiveShadow = m === crowns; m.frustumCulled = false; town.add(m); }
  return { list, crowns, trunks };
}
const dummy = new T.Object3D();
function sizeForest(f, years, pop) {
  f.list.forEach((t, i) => {
    const c = shade.crownOf(t, years), s = pop ? pop(i) : 1, cm = shade.allo.grow(t.key, t.cm, years), rz = (c.top - c.base) / 2;
    dummy.rotation.y = i; dummy.position.set(t.x, (c.base + rz) * s, -t.y); dummy.scale.set(c.r * s + 0.001, rz * s + 0.001, c.r * s + 0.001); dummy.updateMatrix(); f.crowns.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 0; const w = Math.max(0.07, cm / 200); dummy.scale.set(w, (c.base + rz) * s + 0.001, w); dummy.updateMatrix(); f.trunks.setMatrixAt(i, dummy.matrix);
  });
  f.crowns.instanceMatrix.needsUpdate = f.trunks.instanceMatrix.needsUpdate = true; f.crowns.computeBoundingSphere();
}

// ---------- state to screen ----------
const HOT = new T.Color("#e8351a"), COOL = new T.Color("#1d5fd1"), FAINT_HOT = new T.Color("#e2b4a8"), FAINT_COOL = new T.Color("#8fa6cf"), mixed = new T.Color();
const sunFor = (h = state.hour) => { const [m, d] = state.date.split("-").map(Number); return sunAt(edt(m, d, h), scene.area.lat, scene.area.lon); };
const clock = h => { const m = Math.round((h % 1) * 60), H = Math.floor(h); return `${(H + 11) % 12 + 1}:${String(m).padStart(2, "0")} ${H < 12 ? "AM" : "PM"}`; };
let exposure;

function update(trees = true) {
  const sun = sunFor();
  exposure = shade.exposure(sun, state.years, state.planted);
  for (let k = 0; k < shade.N; k++) { const w = shade.weight[k]; mixed.copy(w ? COOL : FAINT_COOL).lerp(w ? HOT : FAINT_HOT, Math.max(0, (exposure[k] - 0.2) / 0.8)); ribbon.setColorAt(k, mixed); }
  ribbon.instanceColor.needsUpdate = true;
  sunLight.position.set(Math.sin(sun.az) * Math.cos(sun.alt), Math.sin(sun.alt), -Math.cos(sun.az) * Math.cos(sun.alt)).multiplyScalar(1400);
  sunLight.color.set("#ffc27a").lerp(new T.Color("#fff3dc"), Math.min(1, sun.alt / 0.6));
  if (trees) { sizeForest(oldTrees, state.years); if (newTrees) sizeForest(newTrees, state.years); }
  renderer.shadowMap.needsUpdate = true;

  const now = shade.score(exposure), dir = state.hour < 12 ? "to" : "from";
  $("share").textContent = pct(now.share);
  $("shareText").textContent = `of the walk ${dir} ${said(shortName())} is in full sun at ${clock(state.hour)}`;
  $("clock").textContent = clock(state.hour);
  $("yearText").textContent = state.years ? `${state.years} (${BASE_YEAR + state.years})` : "today";
  $("debt").textContent = `That is ${Math.round(now.hours)} hours in the sun if each of the ${shade.units.toLocaleString("en-US")} homes within ${Math.round(shade.radius)} m walks it once. We call that the shade debt.`;
  const rows = [["Today", shade.exposure(sun)], [`${BASE_YEAR + HORIZON}, no new trees`, shade.exposure(sun, HORIZON)]];
  if (state.planted.length) rows.push([`${BASE_YEAR + HORIZON}, your ${state.planted.length}`, shade.exposure(sun, HORIZON, state.planted)]);
  $("bars").replaceChildren(...rows.map(([label, e]) => {
    const r = el("div", null, "row"), rail = el("div", null, "rail"), bar = el("i"), v = shade.score(e).share; bar.style.width = v * 100 + "%"; rail.append(bar); r.append(el("span", label), rail, el("b", pct(v))); return r;
  }));
  showWalk(); dirty = true;
}
/** "P.S. 005 Dr. Ronald McNair" is too long for the map, so use "P.S. 5". */
const shortName = () => { const n = state.place.name, m = /^([A-Z]\.?[A-Z]\.?S?\.?)\s?([A-Z]?)0*(\d+)\b/.exec(n); return m ? `${m[1]} ${m[2]}${m[3]}` : n; };
/** A place's name inside a sentence: a pin dropped on the map has no proper name. */
const said = name => name.replace(/^Spot by/, "the spot by").replace(/^Your spot/, "your spot");
function showWalk() {
  if (!state.home) { $("walkText").textContent = state.building >= 0 ? state.building === goal ? "This is where people are walking to. Click another building to see the walk from there." : Math.hypot(middle(state.building)[0] - shade.dest.x, middle(state.building)[1] - shade.dest.y) < shade.radius ? "The city's records show no homes in that building, so there is no walk to show." : `That building is more than ${Math.round(shade.radius)} m away, so its walk is not counted.` : "No homes are close enough to walk here."; $("walk").disabled = true; return; }
  const h = state.home, w = shade.walk(h, exposure); $("walk").disabled = !!state.walking || h.pts.length < 4;   // right beside the school there is nothing to walk
  $("walkText").textContent = `${h.addr}: ${Math.round(w.minutes)} minutes, ${w.sunMinutes < 1 ? "under 1" : Math.round(w.sunMinutes)} in full sun.`;
}

// ---------- planting ----------
function plant(n, animate = true) {
  const h = state.hour, suns = [h - 0.5, h, h + 0.5].map(sunFor).filter(s => s.alt > 0.09);
  const list = shade.plant(n, { suns, years: HORIZON, palette: PALETTE });
  list.forEach((t, i) => t.rank = i + 1);
  clearTrees();
  if (!list.length) { $("versus").hidden = false; $("versus").textContent = "The city lists no empty spot here that would shade these walks."; return update(); }
  state.plantedFor = { hour: h, date: state.date }; showTrees(list);
  if (list.length < n) $("versus").textContent += ` Only ${list.length} empty spots help here.`;
  pick(list[0], false);
  if (animate && !still) { state.years = 0; $("years").value = 0; update(); grow(); } else { state.years = HORIZON; $("years").value = HORIZON; update(); }
}
/** Put these trees on the map and refresh what the panel says about them. */
function showTrees(list) {
  state.planted = list;
  newTrees = forest(list, ["#1fb24a", "#35c25b", "#17a04a"]);
  const sun = sunFor(), none = shade.score(shade.exposure(sun, HORIZON)).hours, ours = none - shade.score(shade.exposure(sun, HORIZON, list)).hours, luck = none - randomHours(shade, list.length, sun, HORIZON), one = list.length === 1;
  $("versus").hidden = false; $("versus").textContent = luck > 0 ? `${one ? "This tree gives" : "These give"} walkers ${(ours / luck).toFixed(1)} times the shade of ${one ? "one tree" : list.length + " trees"} planted in random empty spots along the same walks.` : "";
  $("plant").textContent = `Replant ${state.count} trees`; $("proposal").disabled = false; $("proposalNote").textContent = `A one-page case for ${one ? "this spot" : `these ${list.length} spots`}, ready to send.`; $("unplant").hidden = false;
}
function clearTrees() {
  if (newTrees) for (const m of [newTrees.crowns, newTrees.trunks]) { town.remove(m); m.geometry.dispose(); m.material.dispose(); }
  newTrees = null; state.planted = []; state.pick = null; ring.visible = false; anim = null;
  $("why").hidden = $("versus").hidden = true; $("proposal").disabled = true; $("proposalNote").textContent = "Plant some trees first."; $("plant").textContent = `Plant ${state.count} trees`; $("unplant").hidden = true;
}
/** Take out one planted tree and keep the rest. */
function removeTree(t) {
  const rest = state.planted.filter(p => p !== t); clearTrees(); rest.forEach((p, i) => p.rank = i + 1);
  if (rest.length) { showTrees(rest); pick(rest[Math.min(t.rank, rest.length) - 1]); } update();
}
function grow() {
  const t0 = performance.now(), list = newTrees;
  anim = t => {
    if (newTrees !== list) return anim = null;
    const s = (t - t0) / 1000;
    if (s < 1.4) { sizeForest(list, 0, i => { const u = Math.min(1, Math.max(0, s * 2.2 - i / list.list.length * 2)); return u * (1 + 0.4 * Math.sin(u * Math.PI)); }); renderer.shadowMap.needsUpdate = dirty = true; return; }
    const y = Math.min(HORIZON, Math.floor((s - 1.4) * 5));
    if (y !== state.years) { state.years = y; $("years").value = y; update(); }
    if (y >= HORIZON) anim = null;
  };
}

// ---------- why this tree: answers read from the Graphify graph ----------
const factItem = l => {
  const li = el("li", l.fact), a = el("a", `${l.source_file} (${l.confidence === "EXTRACTED" ? "read from the source" : "worked out from it"})`);
  if (/^https:\/\//.test(l.source_url)) a.href = l.source_url; a.target = "_blank"; a.rel = "noopener"; li.append(a); return li;
};
function pick(t, fly = true) {
  state.pick = t; $("why").hidden = false;
  $("whyTitle").textContent = `Tree ${t.rank}: ${t.palette.common}`;
  $("whyLead").textContent = `${t.site.addr}. ${t.homes.toLocaleString("en-US")} homes have their shortest route through its shade. By ${BASE_YEAR + HORIZON} it should be about ${Math.round(t.crown.top)} m tall and ${Math.round(t.crown.r * 2)} m wide.`;
  $("facts").replaceChildren(...why.forTree(t).map(factItem));
  $("whyNot").replaceChildren(new Option("Choose a species", ""), ...why.species.filter(n => n.id !== speciesNode(t.palette.latin)).map(n => new Option(n.label, n.id)));
  $("notFacts").replaceChildren();
  ring.visible = true; ring.position.set(t.x, 0.5, -t.y); ring.scale.setScalar(t.crown.r + 2);
  if (fly && !state.walking) flyTo(t.x, t.y, 90);
  dirty = true;
}
$("whyNot").onchange = e => {
  const id = e.target.value, t = state.pick; if (!id) return $("notFacts").replaceChildren();
  const { allowed, links } = why.forSpecies(id), items = links.map(factItem), p = PALETTE.find(p => speciesNode(p.latin) === id);
  if (allowed && p) { const c = shade.allo.crown(p.key, shade.allo.grow(p.key, t.cm, HORIZON)); items.unshift(el("li", `It would be allowed. Its crown would be about ${(c.r * 2).toFixed(1)} m wide in ${BASE_YEAR + HORIZON}, against ${(t.crown.r * 2).toFixed(1)} m for the ${t.palette.common.toLowerCase()}.` + (c.r > t.crown.r ? " The app spreads new trees across species, so this one went to another spot." : ""))); }
  $("notFacts").replaceChildren(...items);
};

// ---------- homes, camera, street-level walk ----------
const destPin = el("button", "", "pin"), homePin = el("div", "", "pin home"); destPin.title = "Drag to move the destination";
let destTop = 12, homeTop = 12; const destSpot = () => [shade.dest.x, destTop, -shade.dest.y];
const pins = [[destPin, destSpot], [homePin, () => state.home && [state.home.x, homeTop, -state.home.y]]];
$("labels").append(...pins.map(p => p[0]));
const path = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: "#10204a", depthTest: false })); path.renderOrder = 5; world.add(path);
function choose(home, building = home ? buildingAt(home.x, home.y) : -1) {
  state.home = home || null; state.building = building; paint(building); $("goHere").hidden = building < 0 || building === goal; homePin.hidden = !home; path.visible = !!home; if (!home) return;
  homePin.textContent = home.addr; homeTop = roof(building) + 4;
  path.geometry.dispose(); path.geometry = new T.BufferGeometry().setFromPoints([new T.Vector3(home.x, 0.9, -home.y), ...home.pts.map(k => new T.Vector3(shade.X[k], 0.9, -shade.Y[k])), new T.Vector3(shade.dest.x, 0.9, -shade.dest.y)]);
}
function flyTo(x, y, dist) {
  const to = new T.Vector3(x, 0, -y), dir = camera.position.clone().sub(orbit.target).normalize(), cam = to.clone().addScaledVector(dir, dist);
  if (still) { orbit.target.copy(to); camera.position.copy(cam); dirty = true; return; }
  const a = orbit.target.clone(), b = camera.position.clone(), t0 = performance.now();
  flight = t => { let u = Math.max(0, Math.min(1, (t - t0) / 900)); u = u * u * (3 - 2 * u); orbit.target.lerpVectors(a, to, u); camera.position.lerpVectors(b, cam, u); dirty = true; if (u >= 1) flight = null; };
}
function startWalk() {
  if (!state.home) return; stopWalk(); const ks = state.home.pts.slice(); if (state.hour >= 12) ks.reverse();
  const pts = ks.map(k => new T.Vector3(shade.X[k], 1.6, -shade.Y[k])); if (pts.length < 4) return;
  const curve = new T.CatmullRomCurve3(pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1)), total = shade.walk(state.home, exposure).metres;
  state.walking = { ks, curve, total, t0: performance.now(), last: performance.now(), f: 0, back: [camera.position.clone(), orbit.target.clone()] };
  orbit.enabled = false; path.visible = false; $("hud").hidden = false; $("key").hidden = true; $("labels").hidden = true; $("walk").disabled = true; camera.fov = 68; camera.updateProjectionMatrix();
}
function stopWalk() {
  const w = state.walking; if (!w) return; camera.position.copy(w.back[0]); orbit.target.copy(w.back[1]); camera.fov = 42; camera.updateProjectionMatrix();
  state.walking = null; orbit.enabled = true; path.visible = !!state.home; $("hud").hidden = true; $("key").hidden = false; $("labels").hidden = false; showWalk(); dirty = true;
}
function stepWalk(t) {
  const w = state.walking, secs = Math.min(40, Math.max(14, w.total / 16)); w.f += Math.max(0, Math.min(0.1, (t - w.last) / 1000)) / secs; w.last = t;   // a frame's clock can start just before the click's
  if (w.f >= 1) return stopWalk();
  const p = w.curve.getPointAt(w.f), q = w.curve.getPointAt(Math.min(1, w.f + 14 / w.total)); camera.position.copy(p); if (p.distanceTo(q) > 1) camera.lookAt(q.x, 2.4, q.z);
  const at = Math.min(w.ks.length - 1, Math.floor(w.f * w.ks.length)); let sun = 0; for (let i = 0; i <= at; i++) sun += shade.seg[w.ks[i]] * exposure[w.ks[i]];
  const lit = exposure[w.ks[at]] > 0.5; $("hudState").textContent = lit ? "In full sun" : "In shade"; $("hudState").className = lit ? "" : "shade";
  $("hudTime").textContent = `${(sun / 72).toFixed(1)} of ${(w.total / 72).toFixed(0)} minutes in the sun so far`; dirty = true;
}

// ---------- proposal ----------
function topMap(size = 1400) {
  const c = el("canvas"); c.width = size; c.height = size * 0.62; const g = c.getContext("2d"), R = Math.max(150, ...state.planted.map(t => Math.max(Math.abs(t.x - shade.dest.x), Math.abs(t.y - shade.dest.y) / 0.62))) + 50, s = size / 2 / R;
  const X = x => size / 2 + (x - shade.dest.x) * s, Y = y => c.height / 2 - (y - shade.dest.y) * s;
  g.fillStyle = "#eef2fb"; g.fillRect(0, 0, c.width, c.height);
  for (const [b, [, , p]] of scene.buildings.entries()) { g.fillStyle = b === goal ? "#008a5e" : "#cdd5e6"; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i] / 10), Y(p[i + 1] / 10)); g.fill(); }
  const e = shade.exposure(sunFor(state.plantedFor.hour), HORIZON, state.planted), most = shade.weight.reduce((a, b) => Math.max(a, b), 1);
  for (let k = 0; k < shade.N; k++) { const w = shade.weight[k]; if (!w) continue; g.fillStyle = e[k] > 0.5 ? "#e8351a" : "#1d5fd1"; g.beginPath(); g.arc(X(shade.X[k]), Y(shade.Y[k]), s * (1.6 + 2.4 * Math.sqrt(w / most)), 0, 7); g.fill(); }
  g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 20px Overpass, Arial";
  for (const t of state.planted.slice().reverse()) { g.fillStyle = "#00674a"; g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.arc(X(t.x), Y(t.y), 17, 0, 7); g.fill(); g.stroke(); g.fillStyle = "#fff"; g.fillText(t.rank, X(t.x), Y(t.y) + 2); }
  return c;
}
const COLS = [["No.", t => t.rank], ["Address", t => t.site.addr], ["Between", t => t.site.cross || "not recorded"], ["City record", t => t.site.id], ["Suggested tree", t => t.palette.common], ["Homes whose route it shades", t => t.homes.toLocaleString("en-US")]];
function proposal() {
  const { hour, date } = state.plantedFor, n = state.planted.length, keep = [state.date]; state.date = date;
  const sun = sunFor(hour), a = shade.score(shade.exposure(sun)), b = shade.score(shade.exposure(sun, HORIZON)), c = shade.score(shade.exposure(sun, HORIZON, state.planted)), map = topMap(); state.date = keep[0];
  const boards = [...new Set(state.planted.map(t => t.site.cb))].filter(Boolean).sort(), place = state.place, at = said(place.name), heat = places.find(p => p.zip === place.zip)?.heat || 0, when = `${clock(hour)} in ${date === "6-15" ? "mid June" : "early September"}`, trip = `${hour < 12 ? "to" : "from"} ${at}`;
  const P = $("paper"), h1 = el("h1", `${n === 1 ? "One tree" : n + " trees"} to plant first around ${at}`); h1.id = "sheetTitle";
  const nums = el("div", null, "nums"); for (const [v, l] of [[pct(a.share), "of the walk in full sun today"], [pct(b.share), `in ${BASE_YEAR + HORIZON} with no new trees`], [pct(c.share), `in ${BASE_YEAR + HORIZON} with these ${n}`]]) { const d = el("div"); d.append(el("b", v), el("span", l)); nums.append(d); }
  const img = el("img"); img.src = map.toDataURL("image/png"); img.alt = `Map of the ${n} proposed planting spots around ${at}`;
  const table = el("table"), head = el("tr"), wrap = el("div", null, "scroll"); COLS.forEach(([l]) => head.append(el("th", l))); table.append(head);
  for (const t of state.planted) { const r = el("tr"); COLS.forEach(([, f]) => r.append(el("td", f(t)))); table.append(r); } wrap.append(table);
  P.replaceChildren(h1,
    el("p", `To: ${new Intl.ListFormat("en-US").format(["NYC Parks Forestry", ...boards.map(b => `${BOROUGHS[Math.floor(b / 100)]} Community Board ${b % 100}`)])}`),
    el("p", `${heat >= 4 ? `The city has funded a tree in every viable spot in the most heat-vulnerable areas by the end of 2027, and it rates zip code ${place.zip} ${heat} out of 5 for heat vulnerability. We ask that these ${n} spots come first.` : `Parks plants street trees neighborhood by neighborhood, most heat-vulnerable first.${heat ? ` The city rates zip code ${place.zip} ${heat} out of 5.` : ""} When our turn comes, we ask that these ${n} spots go first.`} Parks already lists each one as an empty planting space, and together they shade the busiest walking routes ${trip} at ${when}.`),
    nums, img, el("p", `Modeled sidewalks in ${BASE_YEAR + HORIZON} with these trees grown. Blue is shade, red is full sun, and the green building is ${at}. Numbers mark the new trees.`, "note"),
    el("h2", "The spots, in order"), wrap,
    el("h2", "How we chose them"),
    el("p", `We modeled the shadows of ${scene.buildings.length.toLocaleString("en-US")} buildings and ${scene.trees.length.toLocaleString("en-US")} living trees from NYC Open Data, then traced the shortest sidewalk route from ${shade.units.toLocaleString("en-US")} nearby homes to ${at}. We tested all ${scene.spaces.length} empty spots and kept the ones that remove the most sun from those walks once grown. Suggested species are on the Parks 2026 approved list, and none goes over 10% of local trees.`),
    el("h2", "What still needs checking"),
    el("p", "Routes are estimates, not counts of children. Tree sizes come from USDA equations measured in Queens and assume every tree survives. Wires, signs, driveways and buried pipes are not in our data, so a Parks forester should confirm each spot, and Parks makes the final choice of species."),
    el("p", "Sources: NYC Open Data (forestry tree points, forestry planting spaces, building footprints, centerline, PLUTO), NYC Parks Tree Planting Standards 2026, USDA Urban Tree Database, NYC Heat Vulnerability Index, Streetsblog NYC (April 30, 2025).", "note"));
  $("said").textContent = ""; $("sheet").showModal();
}
$("copy").onclick = async () => {
  const text = [...$("paper").children].map(n => n.classList.contains("scroll") ? [...n.querySelectorAll("tr")].map(r => [...r.children].map(c => c.textContent).join("\t")).join("\n") : n.classList.contains("nums") ? [...n.children].map(d => d.firstChild.textContent + " " + d.lastChild.textContent).join("\n") : n.textContent).filter(Boolean).join("\n\n");
  try { await navigator.clipboard.writeText(text); $("said").textContent = "Copied"; } catch { $("said").textContent = "Copying was blocked. Select the text instead."; }
};
$("save").onclick = async () => {
  $("said").textContent = "";
  const css = "body{font:16px/1.45 Arial,sans-serif;color:#10204a;max-width:760px;margin:40px auto;padding:0 20px}img{width:100%}.nums{display:flex;gap:30px;margin:18px 0}.nums b{display:block;font-size:32px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:5px 8px 5px 0;border-bottom:1px solid #cfd6e6}.note{font-size:13px}";
  const html = `<!DOCTYPE html><meta charset="utf-8"><title>Trees to plant first</title><style>${css}</style>${$("paper").innerHTML}`, filename = "shade-debt-proposal.html", data = new Blob([html], { type: "text/html" });
  try {
    if (window.claude?.use) { const d = await window.claude.use("downloads"); if (!d) throw 0; await d.save({ filename, data }); }
    else { const a = el("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    $("said").textContent = "Saved";
  } catch { $("said").textContent = "The download did not go through. Use Copy text instead."; }
};
$("close").onclick = () => $("sheet").close();
$("proposal").onclick = proposal;

// ---------- controls ----------
let playing = false, lastTick = 0;
$("hour").oninput = e => { state.hour = +e.target.value; playing = false; $("play").textContent = "Play day"; update(false); };
$("date").onchange = e => { state.date = e.target.value; update(false); };
$("years").oninput = e => { anim = null; state.years = +e.target.value; update(); };
const setPlaying = on => { playing = on; $("play").textContent = on ? "Pause" : "Play day"; };
$("play").onclick = () => { setPlaying(!playing); if (playing && state.hour >= 18.5) state.hour = 7; };
$("counts").onclick = e => { const n = +e.target.dataset.n; if (!n) return; state.count = n; for (const b of $("counts").children) b.setAttribute("aria-pressed", b === e.target); $("plant").textContent = `${state.planted.length ? "Replant" : "Plant"} ${n} trees`; };
$("unplant").onclick = () => { clearTrees(); update(); };
$("unplantOne").onclick = () => { if (state.pick) removeTree(state.pick); };
$("plant").onclick = () => { stopWalk(); plant(state.count); };
$("walk").onclick = startWalk; $("stopWalk").onclick = stopWalk; addEventListener("keydown", e => e.key === "Escape" && stopWalk());
const middle = i => { const p = scene.buildings[i][2]; let x = 0, y = 0; for (let k = 0; k < p.length; k += 2) { x += p[k]; y += p[k + 1]; } return [x / p.length / 5, y / p.length / 5]; };
$("goHere").onclick = () => { if (state.building >= 0) moveTo(...middle(state.building)); };
const ray = new T.Raycaster(), ptr = new T.Vector2(); let down = null;
$("view").addEventListener("pointerdown", e => down = [e.clientX, e.clientY]);
$("view").addEventListener("pointerup", e => {
  if (!down || state.walking || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = $("view").getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ptr, camera);
  if (newTrees) { const hit = ray.intersectObject(newTrees.crowns)[0]; if (hit) { pick(newTrees.list[hit.instanceId], false); $("why").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }); return; } }
  const hit = ray.intersectObject(houses.mesh)[0]; if (!hit) return;
  const i = houses.at(hit.face), [x, y] = middle(i), close = shade.homes.map(h => [Math.hypot(h.x - x, h.y - y), h]).filter(([d]) => d < 90).sort((a, b) => a[0] - b[0]);
  choose(i === goal ? null : (close.find(([, h]) => buildingAt(h.x, h.y) === i) || close.find(([d]) => d < 15))?.[1], i); showWalk(); dirty = true;
});

// ---------- loop ----------
let dirty = true; const v3 = new T.Vector3();
function resize() { const r = $("stage").getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); dirty = true; }
const sizer = new ResizeObserver(resize); sizer.observe($("stage"));
orbit.addEventListener("change", () => dirty = true);
function frame(t) {
  requestAnimationFrame(frame);
  if (anim) anim(t); if (flight) flight(t);
  if (playing && t - lastTick > 90) { lastTick = t; state.hour += 0.125; if (state.hour >= 18.5) { state.hour = 18.5; playing = false; $("play").textContent = "Play day"; } $("hour").value = state.hour; update(false); }
  if (state.walking) stepWalk(t); else orbit.update();
  if (!dirty) return; dirty = false;
  renderer.render(world, camera);
  const W = $("stage").clientWidth, H = $("stage").clientHeight;
  for (const [n, at] of pins) { const q = at(); if (!q) continue; v3.set(...q).project(camera); n.style.visibility = v3.z < 1 ? "visible" : "hidden"; n.style.transform = `translate(${(v3.x + 1) / 2 * W}px,${(1 - v3.y) / 2 * H}px) translate(-50%,-100%)`; }
}

// ---------- opening places ----------
let opening = null;
const busy = text => { $("busy").hidden = !text; $("busyText").textContent = text || ""; };
let sayTimer; const say = text => { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(sayTimer); sayTimer = setTimeout(() => $("toast").hidden = true, 6000); };

/** Open any place, from its ready-made scene if it has one and the city's live data if not. True if it opened. */
async function open(place, recenter = true) {
  opening?.abort(); const ctl = opening = new AbortController(), NO_WALKS = "There are no homes and sidewalks close enough to walk here. Try a spot on a residential street.";
  stopWalk(); setPlaying(false); busy(`Opening ${place.name}…`);
  try {
    const next = place.ready ? await grab(`data/areas/${place.id}.json`, ctl.signal)
      : await loadArea(place, allometry, f => { if (ctl === opening) busy(`Reading city records for ${place.name}: ${Math.round(f * 100)}%`); }, ctl.signal);
    if (ctl !== opening) return false;
    const engine = new Shade(next, allometry); if (!engine.units) throw new Error(NO_WALKS);
    clearTrees(); scene = next; shade = engine; state.place = { ...place, hood: next.area.hood, borough: next.area.borough, zip: next.area.zip };
    buildTown(); arrive(place.bin);
    if (recenter) { const k = Math.min(2.4, Math.max(1, roof(scene.buildings.reduce((m, b, i, all) => Math.hypot(b[2][0], b[2][1]) < 1500 && (m < 0 || b[0] > all[m][0]) ? i : m, -1)) / 60)); orbit.target.set(0, 0, 20); camera.position.set(-150 * k, 260 * k, 330 * k); }
    update(); busy(""); return true;
  } catch (e) {
    if (ctl !== opening) return false;
    busy(""); say(e.message === NO_WALKS ? NO_WALKS : `${place.name} did not load. Check your connection and try again.`); return false;
  }
}
/** Refresh everything that depends on where people are walking to. */
function arrive(bin) {
  const d = shade.dest; goal = buildingAt(d.x, d.y, bin); destTop = roof(goal) + 6; paintRibbon(); why.join(shade);
  destPin.textContent = shortName(); $("placeName").textContent = state.place.name; $("placeWhere").textContent = [state.place.hood, state.place.borough].filter(Boolean).join(", ");
  // start on the walk of at least six minutes that 25 new trees would help most, so the change is easy to see
  const sun = sunFor(15), before = shade.exposure(sun, HORIZON), after = shade.exposure(sun, HORIZON, shade.plant(25, { suns: [sun], years: HORIZON, palette: PALETTE }));
  const helped = h => shade.walk(h, before).sunMinutes - shade.walk(h, after).sunMinutes, long = shade.homes.filter(h => shade.walk(h, before).minutes >= 6);
  choose((long.length ? long : shade.homes.slice()).sort((a, b) => helped(b) - helped(a))[0]);
}
/** Move the destination. Short moves reuse the loaded map; longer ones load the city's data around the new spot. */
async function moveTo(x, y) {
  const a = scene.area, lat = a.lat + y / 111132, lon = a.lon + x / (111320 * Math.cos(a.lat * Math.PI / 180)), far = Math.hypot(x, y);
  const near = shade.scene.homes.reduce((m, h) => { const d = Math.hypot(h[0] / 10 - x, h[1] / 10 - y); return d < m[0] ? [d, h[3]] : m; }, [60, ""])[1];
  const spot = { name: near ? `Spot by ${near}` : "Your spot", kind: "spot", address: "", lat, lon, borough: a.borough, hood: "", zip: "" };
  if (far > 150 && await isLive()) { if (await open(spot, false)) { const shift = new T.Vector3(x, 0, -y); orbit.target.sub(shift); camera.position.sub(shift); dirty = true; } return; }
  if (far > 420) return say("That is past the edge of this map. Drop the pin closer, or choose another place.");
  const old = shade.dest; shade.setDestination(x, y);
  if (!shade.units) { shade.setDestination(old.x, old.y, old.x || old.y ? "" : a.address); return say("There are no homes and sidewalks close enough to walk to that spot."); }
  clearTrees(); state.place = { ...spot, hood: a.hood, zip: a.zip }; arrive(); update();
}
const showPlaces = setupPlaces(places, () => state.place, open);
$("change").onclick = showPlaces;
const graphView = setupGraph({ why, factItem, speciesNode, planted: () => state.planted, place: () => state.place });
$("openGraph").onclick = () => graphView.open(); $("seeTree").onclick = () => graphView.tree(state.pick);

// dragging the green pin
const groundAt = (cx, cy) => { const r = $("view").getBoundingClientRect(); ptr.set((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2); ray.setFromCamera(ptr, camera); return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); };
let drag = null;
destPin.onpointerdown = e => { destPin.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY }; orbit.enabled = false; };
destPin.onpointermove = e => {
  if (!drag || (!drag.at && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6)) return;
  const p = groundAt(e.clientX, e.clientY); if (!p) return;
  drag.at = p; ring.visible = true; ring.position.set(p.x, 0.5, p.z); ring.scale.setScalar(14); pins[0][1] = () => [p.x, 3, p.z]; dirty = true;
};
destPin.onpointerup = destPin.onpointercancel = e => {
  const at = e.type === "pointerup" && drag?.at; drag = null; orbit.enabled = !state.walking; ring.visible = false; pins[0][1] = destSpot; dirty = true;
  if (at) moveTo(at.x, -at.z);
};
destPin.onkeydown = e => { const step = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key]; if (step) { e.preventDefault(); moveTo(shade.dest.x + step[0], shade.dest.y + step[1]); } };

async function boot(saved = {}) {
  if (saved.hour) { state.hour = saved.hour; state.date = saved.date; $("hour").value = saved.hour; $("date").value = saved.date; }
  resize();
  if (!(saved.place && await open(saved.place)) && !await open(places.find(p => p.id === "sK109"))) return;
  const home = saved.home && shade.homes.find(h => h.addr === saved.home); if (home) choose(home);
  if (saved.trees) plant(saved.trees, false);
  state.years = saved.years || 0; $("years").value = state.years;
  update(); $("loading").remove(); requestAnimationFrame(frame);
  if (!saved.place) showPlaces();
}
window.claude?.hot?.snapshot?.(() => ({ place: state.place, hour: state.hour, date: state.date, years: state.years, trees: state.planted.length, home: state.home?.addr }));
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot();
window.shadeDebt = { state, update, open, moveTo, get shade() { return shade; } };      // for poking around in the console
