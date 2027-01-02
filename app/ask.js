// Answers questions by searching the Graphify graph and walking it. No AI model runs here: every answer is a set of
// facts that are in the graph, with their sources, and the app says so when the graph has nothing.
const STOP = new Set("a an and are as at be been by can could do does did for from get go goes grow grows growing going had has have how i if in into is it its just like me my need of on or our out should so than that the their them there these they this to up us was we what where which who why will with would you your tree trees street streets plant planted planting plants kind kinds type types good best spot spots new york city nyc use used want about tell much many long put parks listed lists able take takes".split(" "));
// everyday words, and the words that the documents use for the same thing
const SAME = { dry: "drought", flood: "wet", flooding: "wet", rain: "rain wet", storm: "rain wet", salty: "salt", snow: "salt", windy: "wind", smog: "pollution", polluted: "pollution", exhaust: "pollution", poop: "dog waste", pee: "dog waste", dogs: "dog", chop: "cutting", cut: "cutting", remove: "cutting", kill: "cutting", trim: "pruning", prune: "pruning", branch: "pruning", month: "season", season: "season", far: "clearance stay", distance: "clearance stay", close: "clearance stay", near: "clearance stay", space: "clearance stay", money: "funding cost", price: "cost", expensive: "cost", pay: "funding donation", paid: "funding", donate: "donation", ask: "request", order: "request", apply: "permit", myself: "own permit", own: "own permit", allowed: "permit allowed", legal: "permit allowed", banned: "not allowed", cool: "cool cooler", cooling: "cool cooler", temperature: "temperature cooler", hot: "heat vulnerability", heat: "heat vulnerability", fast: "growth", slow: "growth slow", slowly: "growth slow", when: "season", different: "diversity", wires: "overhead wire", lines: "overhead wire", quickly: "growth", tall: "reaches large", big: "large", small: "small narrow", tiny: "small narrow", power: "overhead wire", cable: "overhead wire", hydrant: "hydrant", sign: "sign", die: "guaranteed replace", dead: "guaranteed replace", dies: "guaranteed replace", bucket: "watering", drink: "watering", volunteer: "neighbor watering", help: "neighbor watering", resident: "neighbor", spread: "diversity", mix: "diversity", variety: "diversity", gas: "gas", bike: "bike", car: "car", first: "first vulnerable", priority: "first vulnerable", chosen: "pick species", choose: "pick species", decide: "pick species", pick: "pick species", picks: "pick species", chooses: "pick species", decides: "pick species" };
const stem = w => w.replace(/(?:ies)$/, "y").replace(/([^s])s$/, "$1").replace(/(?:ing|ed)$/, "");
export const words = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w));
const terms = text => words(text).flatMap(w => [w, ...(SAME[w] || SAME[w.replace(/s$/, "")] || "").split(" ")]).filter(Boolean).map(stem);
const HOME = new Set(["reaches", "planted_only_in", "fits", "needs"]);      // links that carry a rule about the thing back to the species
const plain = text => words(text).map(stem);
const PLACES = new Set(["school", "library", "neighborhood", "zip", "spot"]), QUIET = new Set(["documents"]);

export class Ask {
  constructor(why) {
    this.why = why; this.docs = new Map(); this.count = new Map(); this.links = [];
    for (const list of why.base.values()) for (const l of list) if (!QUIET.has(l.relation) && !PLACES.has(why.nodes.get(l.source).kind)) this.links.push(l);
    this.total = this.links.length; for (const l of this.links) for (const t of this.bag(l)) this.count.set(t, (this.count.get(t) || 0) + 1);
    this.names = new Map(why.graph.nodes.map(n => [n.id, ` ${words(n.label).join(" ")} `]));
  }
  label(id) { return this.why.nodes.get(id)?.label || ""; }
  bag(l) { if (!this.docs.has(l)) this.docs.set(l, new Set(plain(`${this.label(l.source)} ${this.label(l.target)} ${l.fact}`))); return this.docs.get(l); }
  idf(t) { return Math.log(1 + this.total / (this.count.get(t) || this.total)); }

  /** Things the question names: a species, a zip code, a neighborhood, a school, or "here". */
  named(q, here) {
    const text = ` ${words(q).join(" ")} `, found = [], add = id => id && !found.includes(id) && found.push(id);
    for (const n of this.why.graph.nodes) {
      const name = this.names.get(n.id).trim();
      if (n.kind === "species" && name.split(" ").some(w => w.length > 3 && !["northern", "silver", "japanese", "american", "london", "thornless", "norway", "green"].includes(w) && (text.includes(` ${w} `) || text.includes(` ${w}s `)) || name.length > 5 && text.includes(` ${name} `))) add(n.id);
      else if (n.kind === "zip" && text.includes(` ${n.label.slice(-5)} `)) add(n.id);
      else if (n.kind === "neighborhood" && n.label.split(/[-(,)]/).some(part => { const w = words(part).join(" "); return w.length > 4 && text.includes(` ${w} `); })) add(n.id);
      else if ((n.kind === "school" || n.kind === "library") && name.length > 4 && text.includes(` ${name} `)) add(n.id);
    }
    const maple = found.filter(id => this.why.nodes.get(id).kind === "species"), exact = maple.filter(id => text.includes(this.names.get(id)));     // "red maple" is not also Norway maple
    const out = exact.length ? found.filter(id => !maple.includes(id) || exact.includes(id)) : found;
    if (!out.some(id => PLACES.has(this.why.nodes.get(id).kind)) && /\b(here|this (school|place|area|block|street|neighborhood|library|zip|spot)|my (school|area|block|street|neighborhood))\b/i.test(q)) out.push(...here.slice(0, 1));
    return out;
  }
  /** The shortest way through the graph from one thing to another, following the links. */
  path(from, to) {
    const back = new Map([[from, null]]), line = [from];
    for (const id of line) { if (id === to) break; for (const l of this.why.out(id)) if (!QUIET.has(l.relation) && !back.has(l.target)) { back.set(l.target, l); line.push(l.target); } }
    const found = []; for (let l = back.get(to); l; l = back.get(l.source)) found.unshift(l); return found;
  }
  /** The things a run of links passes through, in order, whichever way each link points. */
  stops(links) {
    if (!links.length) return [];
    const [a, b] = links, first = b && (a.source === b.source || a.source === b.target) ? a.target : a.source, ids = [first];
    for (const l of links) ids.push(l.source === ids.at(-1) ? l.target : l.source); return ids;
  }
  /** Everything the graph says about one thing. */
  about(id) {
    const into = []; for (const list of [...this.why.base.values(), ...this.why.local.values()]) for (const l of list) if (l.target === id && l.relation !== "documents") into.push(l);
    return [...this.why.out(id).filter(l => l.fact), ...into];
  }
  answer(q, here = []) {
    const names = this.named(q, here), asked = [...new Set(terms(q))], known = asked.filter(t => this.count.has(t) && !names.some(id => plain(this.label(id)).includes(t)));
    if (!names.length && known.length > 1 && !/season|month/i.test(q)) known.splice(0, known.length, ...known.filter(t => t !== "season"));     // "when should I water" is about water
    const score = l => { let s = 0; const title = plain(`${this.label(l.source)} ${this.label(l.target)}`); for (const t of known) if (this.bag(l).has(t)) s += this.idf(t) * (title.includes(t) ? 2 : 1); return s; };
    const ranked = this.links.map(l => [score(l), l]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]), top = ranked[0]?.[0] || 0;
    const places = names.filter(id => PLACES.has(this.why.nodes.get(id).kind)), species = names.filter(id => !places.includes(id));

    if (places.length) {                                          // a place: follow it to its heat rating and its turn
      const way = this.path(places[0], "program"); if (way.length) return { lead: `From ${this.label(places[0])} to the city's planting order:`, path: way, facts: way };
      const facts = this.about(places[0]).slice(0, 6); return { lead: `What the graph has on ${this.label(places[0])}:`, path: [], facts };
    }
    if (species.length) {
      const mine = species.slice(0, 2).flatMap(id => this.why.out(id).filter(l => l.relation !== "sized_by" && l.relation !== "gives")), on = mine.filter(l => known.some(t => this.bag2(l).has(t)));
      // one step further: a rule about something this species is, such as wires and large trees
      const joined = on.length ? [] : ranked.map(r => r[1]).filter(l => this.bag(l).size).flatMap(l => mine.filter(m => HOME.has(m.relation) && (m.target === l.target || m.target === l.source) && m !== l && !l.source.startsWith("sp_")).map(m => [m, l])).slice(0, 1);
      if (joined.length) return { lead: "Two facts join up to answer that:", path: joined[0], facts: joined[0] };
      if (on.length) return { lead: `${on.length === 1 ? "One fact answers" : `${on.length} facts answer`} that:`, path: on.slice(0, 1), facts: on };
      if (known.length && top > 2) { const near = ranked.slice(0, 3).map(r => r[1]); return { lead: `The graph has nothing that links ${species.map(id => this.label(id)).join(" or ")} to that. The closest facts it has:`, path: [], facts: [...near, ...mine.slice(0, 3)] }; }
      return { lead: `What the graph has on ${species.slice(0, 2).map(id => this.label(id)).join(" and ")}:`, path: [], facts: mine };
    }
    if (top < 2) return { lead: "The graph has nothing on that. It knows planting rules, species, tree care, costs and heat ratings.", path: [], facts: [] };
    const facts = ranked.filter(([s]) => s >= top * 0.62).slice(0, 8).map(r => r[1]);
    return { lead: facts.length === 1 ? "One fact answers that:" : `The ${facts.length} closest facts in the graph:`, path: facts.length > 1 && facts[0].target === facts[1].source ? facts.slice(0, 2) : [], facts };
  }
  bag2(l) { return new Set(plain(`${this.label(l.target)} ${l.relation.replace(/_/g, " ")} ${l.fact}`)); }
}
