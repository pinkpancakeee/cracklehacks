// The "choose another place" window: a dot map of every public school and library, and a search box.
import { findAddress, query } from "./city.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const HEAT = ["#8b95ad", "#4a86d9", "#8fa0c4", "#e0a48f", "#ea6a4c", "#d3240b"];   // not rated, then 1 to 5

let liveCheck = null;
/** Can this page reach the city's data site? Some hosts block it, and then only the ready-made places open. */
export const isLive = () => liveCheck ??= query("fwpa-qxaf", { select: "ntaname", limit: 1 }, AbortSignal.timeout?.(8000)).then(() => true, () => false);

export function setupPlaces(places, here, open) {
  let live = false, dots = [], hover = null, searching = null;
  const ready = places.filter(p => p.ready), usable = p => live || p.ready || p.kind === "address";
  const KX = Math.cos(40.7 * Math.PI / 180), lons = places.map(p => p.lon), lats = places.map(p => p.lat);
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const go = p => { $("places").close(); open(p); };

  function draw() {
    const c = $("city"), w = c.clientWidth, h = Math.round(w * 0.98), q = Math.min(devicePixelRatio, 2); c.width = w * q; c.height = h * q; c.style.height = h + "px";
    const g = c.getContext("2d"), s = Math.min((w - 24) / ((east - west) * KX), (h - 24) / (north - south)), at = p => [12 + (p.lon - west) * KX * s, 12 + (north - p.lat) * s];
    const circle = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); };
    g.scale(q, q); dots = places.map(p => { const [x, y] = at(p); return { p, x, y, on: usable(p) }; });
    for (const d of dots.slice().sort((a, b) => a.on - b.on)) { g.globalAlpha = d.on ? 1 : 0.28; g.fillStyle = HEAT[d.p.heat]; circle(d.x, d.y, !live && d.on ? 5.5 : 2.7); g.fill(); }
    g.globalAlpha = 1; if (here()) { g.strokeStyle = "#00674a"; g.lineWidth = 3; circle(...at(here()), 10); g.stroke(); }
    if (hover) { g.strokeStyle = "#10204a"; g.lineWidth = 2; circle(hover.x, hover.y, 8); g.stroke(); }
  }

  const row = p => {
    const li = el("li"), b = el("button", p.name, "place"); b.disabled = !usable(p); b.onclick = () => go(p);
    b.append(el("span", [p.address !== p.name && p.address, p.hood || p.borough, p.zip].filter(Boolean).join(", ") + (b.disabled ? " (needs the full version)" : ""))); li.append(b); return li;
  };
  const flat = p => p.flat ??= ` ${p.name} ${p.address} ${p.hood} ${p.borough} ${p.zip}`.toLowerCase().replace(/\./g, "").replace(/ 0+(?=\d)/g, " ");

  async function list() {
    const text = $("find").value, words = text.toLowerCase().replace(/\./g, "").split(/\s+/).filter(Boolean);
    const hits = (words.length ? places.filter(p => words.every(w => flat(p).includes(/^\d/.test(w) ? " " + w.replace(/^0+(?=\d)/, "") : w))) : ready.slice()).sort((a, b) => (b.ready || 0) - (a.ready || 0) || b.heat - a.heat);
    $("found").replaceChildren(...hits.slice(0, 30).map(row));
    $("foundNote").textContent = !words.length ? "A spread of schools in every borough:" : hits.length ? `${hits.length.toLocaleString("en-US")} schools and libraries match.` : "No school or library matches.";
    searching?.abort();
    if (!live || !/^\s*\d+\S*\s+\S/.test(text)) return;
    const ctl = searching = new AbortController(); await new Promise(r => setTimeout(r, 300)); if (ctl.signal.aborted) return;
    const got = await findAddress(text, ctl.signal).catch(() => []); if (ctl.signal.aborted || !got.length) return;
    $("found").prepend(...got.map(row)); $("foundNote").textContent = "Addresses first, then schools and libraries.";
  }

  const dotAt = e => { const r = $("city").getBoundingClientRect(); return dots.filter(d => d.on).map(d => [Math.hypot(d.x - e.clientX + r.left, d.y - e.clientY + r.top), d]).sort((a, b) => a[0] - b[0]).find(([d]) => d < 14)?.[1] || null; };
  $("city").onpointermove = e => { const d = dotAt(e); if (d === hover) return; hover = d; $("dotName").textContent = d ? `${d.p.name}, ${d.p.hood}.${d.p.heat ? ` Heat vulnerability ${d.p.heat} of 5.` : ""}` : "Point at a dot to see its name."; $("city").style.cursor = d ? "pointer" : ""; draw(); };
  $("city").onclick = e => { const d = dotAt(e); if (d) go(d.p); };
  $("find").oninput = list; $("closePlaces").onclick = () => $("places").close();
  const sizer = new ResizeObserver(() => $("places").open && draw()); sizer.observe($("places"));

  return async () => {
    $("places").showModal(); hover = null; list(); draw();
    live = await isLive(); list(); draw();
    $("reach").textContent = live ? "Any school, library or address in the five boroughs works." : `This copy has ${ready.length} places ready, the larger dots. The other ${(places.length - ready.length).toLocaleString("en-US")} need the full version, which reads the city's records live.`;
  };
}
