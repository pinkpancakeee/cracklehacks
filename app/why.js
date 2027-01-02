// Joins one area's facts onto the citywide Graphify graph, then answers questions by walking it.
const OPEN = "https://data.cityofnewyork.us/d/";
const SRC = { spaces: ["NYC Parks planting spaces", OPEN + "82zj-84is"], trees: ["NYC Parks tree points", OPEN + "hn5i-inap"] };
export const speciesNode = latin => "sp_" + latin.toLowerCase().replace(/\W+/g, "_");
const LATIN = /\(([^)]+)\) is (?:not )?on the Parks/;
export const BOROUGHS = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];

export class Why {
  constructor(graph) {
    this.graph = graph; this.nodes = new Map(graph.nodes.map(n => [n.id, n]));
    const url = new Map(graph.nodes.filter(n => n.kind === "source").map(n => [n.label, n.source_url]));
    this.base = new Map(); for (const l of graph.links) this.push(this.base, Object.assign(l, { source_url: url.get(l.source_file) }));
    this.local = new Map();
    this.species = graph.nodes.filter(n => n.kind === "species").map(n => ({ id: n.id, label: n.label, latin: this.base.get(n.id).map(l => LATIN.exec(l.fact)?.[1]).find(Boolean) })).sort((a, b) => a.label.localeCompare(b.label));
  }
  push(map, l) { (map.get(l.source) || map.set(l.source, []).get(l.source)).push(l); }
  out(id) { return [...(this.local.get(id) || []), ...(this.base.get(id) || [])]; }

  /** Add this area's empty spots and how common each species is here. */
  join(shade) {
    this.local = new Map(); const { spaces, area, trees } = shade.scene;
    const add = (source, target, relation, fact, src, sure) => this.push(this.local, { source, target, relation, fact, confidence: sure ? "EXTRACTED" : "INFERRED", source_file: SRC[src][0], source_url: SRC[src][1] });
    for (const s of spaces) {
      add("space_" + s.id, "empty", "recorded_as", `The city lists this exact spot as an empty street planting space (record ${s.id}${s.updated ? ", last updated " + s.updated : ""}).`, "spaces", true);
      add("space_" + s.id, "rule_spacing", "meets", "No living tree is recorded within 20 ft.", "trees", false);
      if (area.zip) add("space_" + s.id, "zip_" + area.zip, "located_in", `It is in or near zip code ${area.zip}.`, "spaces", false);
    }
    for (const p of this.species) {
      const n = shade.speciesCount(p.latin), share = n / (trees.length || 1), over = share > 0.1;
      add(p.id, "rule_diversity", over ? "breaks" : "meets", `${p.label} is ${share < 0.005 ? "under 1" : Math.round(share * 100)}% of the ${trees.length.toLocaleString("en-US")} living trees here` + (over ? ", already past the 10% limit." : ", so there is room for more."), "trees", false);
    }
  }
  /** Walk outward from the given nodes and collect every fact on the way. */
  reach(start, depth = 4) {
    const seen = new Set(start), found = []; let edge = start;
    for (let d = 0; d < depth; d++) { const next = []; for (const id of edge) for (const l of this.out(id)) { found.push(l); if (!seen.has(l.target)) { seen.add(l.target); next.push(l.target); } } edge = next; }
    return found;
  }
  forTree(t) {
    const order = ["recorded_as", "meets", "rated", "ranked_for", "approved_by", "sized_by"];
    return this.reach(["space_" + t.site.id, speciesNode(t.palette.latin)]).filter(l => order.includes(l.relation)).sort((a, b) => order.indexOf(a.relation) - order.indexOf(b.relation));
  }
  /** Rules this species breaks here, or failing that the rules it meets. */
  forSpecies(id) {
    const links = this.out(id).filter(l => l.target.startsWith("rule_")), bad = links.filter(l => l.relation === "breaks" || l.relation === "not_approved_by");
    return { allowed: !bad.length, links: bad.length ? bad : links };
  }
}
