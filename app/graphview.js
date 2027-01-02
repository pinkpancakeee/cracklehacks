// The "Ask the graph" window: a question box and a live drawing of the Graphify graph around the open place.
import { Ask } from "./ask.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const COLOR = { species: "#00674a", rule: "#10204a", program: "#10204a", fact: "#1d5fd1", idea: "#1d5fd1", source: "#8b95ad", heat: "#e8351a", zip: "#e8351a", neighborhood: "#e8351a", school: "#e8351a", library: "#e8351a", spot: "#1fb24a" };
const KEY = [["Species", "species"], ["City rules", "rule"], ["Facts and advice", "idea"], ["Places and heat", "zip"], ["Your planted trees", "spot"], ["Sources", "source"]];
const TRIES = ["When will trees come here?", "Can I plant my own tree?", "Is ginkgo OK under power lines?", "Which trees can take road salt?", "How much water does a new tree need?", "How much cooler does shade make it?"];
const PLACES = new Set(["school", "library", "neighborhood", "zip"]);

export function setupGraph({ why, planted, place, factItem, speciesNode }) {
  const ask = new Ask(why), c = $("net"), g = c.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let dots = new Map(), lines = [], lit = null, route = [], hover = null, heat = 0, view = { x: 0, y: 0, k: 1 }, spots = new Map();
  const kind = id => spots.has(id) ? "spot" : why.nodes.get(id)?.kind, label = id => spots.get(id) || why.nodes.get(id)?.label || "";
  const here = () => { const z = place().zip, known = why.nodes.has("place_" + place().id) ? ["place_" + place().id] : []; return [...known, ...(why.nodes.has("zip_" + z) ? ["zip_" + z] : [])]; };

  /** The rules and species, the open place, the trees planted here, and whatever the last answer used. */
  function gather(extra = []) {
    spots = new Map(planted().map(t => ["space_" + t.site.id, `Tree ${t.rank}, ${t.site.addr}`]));
    const ids = new Set(why.graph.nodes.filter(n => !PLACES.has(n.kind)).map(n => n.id)); for (const id of [...here(), ...spots.keys(), ...extra]) ids.add(id);
    const old = dots; dots = new Map(); let i = 0;
    for (const id of ids) if (label(id)) { const a = i++ * 2.4, r = 14 * Math.sqrt(i); dots.set(id, old.get(id) || { id, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0, n: 0 }); }
    lines = []; for (const d of dots.values()) d.n = 0;
    for (const id of ids) for (const l of why.out(id)) if (dots.has(l.source) && dots.has(l.target)) lines.push(l);
    for (const t of planted()) lines.push({ source: "space_" + t.site.id, target: speciesNode(t.palette.latin), relation: "suggested_species" });
    for (const l of lines) { dots.get(l.source).n++; dots.get(l.target).n++; }
    for (const d of dots.values()) if (!d.n) dots.delete(d.id);
    heat = 1; if (still) while (heat > 0.02) step(); wake();
  }
  function step() {                                               // dots push apart, links pull together
    const a = [...dots.values()];
    for (let i = 0; i < a.length; i++) { const p = a[i]; for (let j = i + 1; j < a.length; j++) { const q = a[j], dx = p.x - q.x || 0.1, dy = p.y - q.y || 0.1, d2 = dx * dx + dy * dy + 40, f = 900 / d2; if (d2 > 90000) continue; p.vx += dx * f / 20; p.vy += dy * f / 20; q.vx -= dx * f / 20; q.vy -= dy * f / 20; } p.vx -= p.x * 0.006; p.vy -= p.y * 0.008; }
    for (const l of lines) { const p = dots.get(l.source), q = dots.get(l.target), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - 60) / d * 0.05 / Math.sqrt(Math.min(p.n, q.n)); p.vx += dx * f; p.vy += dy * f; q.vx -= dx * f; q.vy -= dy * f; }
    for (const p of a) { if (p !== grabbed) { p.x += p.vx * heat; p.y += p.vy * heat; } p.vx *= 0.82; p.vy *= 0.82; } heat *= 0.988;
  }
  let running = false; const wake = () => { if (!running && $("graph").open) { running = true; requestAnimationFrame(loop); } };
  const loop = () => { if (!$("graph").open) return running = false; if (heat > 0.02) { step(); step(); aim(); } draw(); if (heat > 0.02 || grabbed) requestAnimationFrame(loop); else running = false; };
  let held = false;                                               // once someone moves the drawing, stop re-aiming it
  function aim() {
    if (held) return; const show = [...dots.values()].filter(d => !lit || lit.has(d.id)); if (!show.length) return;
    const xs = show.map(d => d.x), ys = show.map(d => d.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min(1.7, (c.clientWidth - 150) / (x1 - x0 + 1), (c.clientHeight - 70) / (y1 - y0 + 1)); view = { k, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  const at = d => [(d.x - view.x) * view.k + c.clientWidth / 2, (d.y - view.y) * view.k + c.clientHeight / 2];
  function draw() {
    const w = c.clientWidth, h = c.clientHeight, q = Math.min(devicePixelRatio, 2); if (c.width !== Math.round(w * q)) { c.width = Math.round(w * q); c.height = Math.round(h * q); } g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, h);
    const on = l => lit && lit.has(l.source) && lit.has(l.target) && (route.length < 2 || route.some((id, i) => i && (l.source === id && l.target === route[i - 1] || l.target === id && l.source === route[i - 1])) || !route.includes(l.source) || !route.includes(l.target));
    for (const pass of [false, true]) for (const l of lines) { if (!!on(l) !== pass) continue; const [x, y] = at(dots.get(l.source)), [u, v] = at(dots.get(l.target)); g.strokeStyle = pass ? "#10204a" : lit ? "#dbe1ef" : "#bcc6dc"; g.lineWidth = pass ? 2.5 : 1; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); }
    const size = d => Math.min(13, 4 + Math.sqrt(d.n) * 1.6), named = [];
    for (const d of dots.values()) { const [x, y] = at(d), bright = !lit || lit.has(d.id); d.sx = x; d.sy = y; d.r = size(d); g.globalAlpha = bright ? 1 : 0.22; g.fillStyle = COLOR[kind(d.id)] || "#1d5fd1"; g.beginPath(); g.arc(x, y, d.r, 0, 7); g.fill(); if (d === hover || lit && bright || !lit && (d.n > 7 || kind(d.id) === "species")) named.push(d); }
    g.globalAlpha = 1; g.font = "600 13px Overpass, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; const taken = [];
    for (const d of named.sort((a, b) => (b === hover) - (a === hover) || route.includes(b.id) - route.includes(a.id) || b.n - a.n)) {
      const t = label(d.id).length > 38 ? label(d.id).slice(0, 36) + "…" : label(d.id), tw = g.measureText(t).width + 8, x = Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, d.sx)), y = Math.max(10, Math.min(h - 10, d.sy + d.r + 11)), box = [x - tw / 2, y - 9, x + tw / 2, y + 9];
      if (d !== hover && taken.some(b => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue; taken.push(box);
      g.strokeStyle = "#eef2fb"; g.lineWidth = 4; g.lineJoin = "round"; g.strokeText(t, x, y + 1); g.fillStyle = "#10204a"; g.fillText(t, x, y + 1);
    }
  }

  /** Light up these facts in the drawing and list them beside it. */
  function show({ lead, path, facts }, focus) {
    route = ask.stops(path); const ids = [...route, ...facts.flatMap(l => [l.source, l.target]), ...(focus ? [focus] : [])];
    gather(ids); lit = ids.length ? new Set(ids) : null; held = false; aim();
    $("lead").textContent = lead; $("answers").replaceChildren(...facts.map(factItem)); $("route").hidden = route.length < 2;
    $("route").replaceChildren(...route.flatMap((id, i) => [...(i ? [" then "] : ["Path: "]), el("b", label(id))]));
    wake(); draw();
  }
  const run = q => { if (!q.trim()) return; $("question").value = q; show(ask.answer(q, here())); };
  const explain = id => { const facts = ask.about(id).slice(0, 24), src = why.nodes.get(id);
    if (spots.has(id)) return showTree(planted().find(t => "space_" + t.site.id === id));
    if (src?.kind === "source") { const from = ask.links.filter(l => l.source_file === src.label); return show({ lead: `${from.length} facts come from ${src.label}:`, path: [], facts: from.slice(0, 24) }, id); }
    show({ lead: `What the graph has on ${label(id)}:`, path: [], facts }, id); };
  const showTree = t => { const id = "space_" + t.site.id; show({ lead: `Why tree ${t.rank} is a ${t.palette.common.toLowerCase()} at ${t.site.addr}:`, path: [], facts: why.forTree(t) }, id); };

  // pointer: click a dot, drag a dot or the whole drawing, scroll or pinch to zoom
  let grabbed = null, pan = null; const fingers = new Map();
  const spot = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, near = ([x, y]) => [...dots.values()].map(d => [Math.hypot(d.sx - x, d.sy - y) - d.r, d]).filter(([d]) => d < 9).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
  const zoom = (f, [x, y]) => { const k = Math.max(0.3, Math.min(5, view.k * f)), ox = x - c.clientWidth / 2, oy = y - c.clientHeight / 2; view.x += ox / view.k - ox / k; view.y += oy / view.k - oy / k; view.k = k; held = true; draw(); };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); const p = spot(e); fingers.set(e.pointerId, p); grabbed = fingers.size === 1 ? near(p) : null; pan = { p, x: view.x, y: view.y, moved: false }; };
  c.onpointermove = e => {
    const p = spot(e), was = fingers.get(e.pointerId);
    if (!was) { const d = near(p); if (d !== hover) { hover = d; c.style.cursor = d ? "pointer" : "grab"; draw(); } return; }
    if (fingers.size === 2) { const other = [...fingers].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(was[0] - other[0], was[1] - other[1]), b = Math.hypot(p[0] - other[0], p[1] - other[1]); fingers.set(e.pointerId, p); pan.moved = true; if (a > 5) zoom(b / a, other); return; }
    fingers.set(e.pointerId, p); if (Math.hypot(p[0] - pan.p[0], p[1] - pan.p[1]) > 4) pan.moved = held = true; if (!pan.moved) return;
    if (grabbed) { grabbed.x = (p[0] - c.clientWidth / 2) / view.k + view.x; grabbed.y = (p[1] - c.clientHeight / 2) / view.k + view.y; heat = Math.max(heat, 0.15); wake(); } else { view.x = pan.x - (p[0] - pan.p[0]) / view.k; view.y = pan.y - (p[1] - pan.p[1]) / view.k; draw(); }
  };
  c.onpointerup = c.onpointercancel = e => { fingers.delete(e.pointerId); const d = grabbed, click = e.type === "pointerup" && !pan?.moved; grabbed = null; if (click && d) explain(d.id); else if (click && lit) { lit = null; route = []; held = false; aim(); draw(); } };
  c.onpointerleave = () => { if (hover) { hover = null; draw(); } };
  c.onwheel = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), spot(e)); };

  $("askForm").onsubmit = e => { e.preventDefault(); run($("question").value); };
  $("tries").replaceChildren(...TRIES.map(q => { const b = el("button", q); b.onclick = () => run(q); return b; }));
  $("netKey").replaceChildren(...KEY.map(([t, k]) => { const s = el("span"), i = el("i"); i.style.background = COLOR[k]; s.append(i, t); return s; }));
  $("closeGraph").onclick = () => $("graph").close(); const sizer = new ResizeObserver(() => { if ($("graph").open) { aim(); draw(); } }); sizer.observe(c);
  const openWindow = () => { $("graph").showModal(); held = false; };
  return {
    open() { openWindow(); lit = null; route = []; $("route").hidden = true; $("answers").replaceChildren(); $("question").value = ""; gather(); $("lead").textContent = `${ask.links.length.toLocaleString("en-US")} facts from ${new Set(ask.links.map(l => l.source_file)).size} public sources. Ask something, or pick a question above.`; aim(); draw(); },
    tree(t) { openWindow(); $("question").value = ""; showTree(t); }, ask(q) { openWindow(); run(q); }
  };
}
