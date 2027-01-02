"""Build the citywide knowledge graph behind "why this tree, here?" and "Ask the graph" with Graphify.

Schools, libraries, neighborhoods, zip codes, heat ratings, species, planting rules and their sources become nodes. The
rules and species facts come from the public documents written up in pipeline/documents. Each edge carries a
plain sentence, a link to where it came from, and Graphify's confidence tag: EXTRACTED (read from the source) or INFERRED
(worked out by us). When someone opens a place, app/why.js joins that area's empty spots and tree counts onto this graph.

    pip install graphifyy
    python pipeline/graph.py      # writes app/data/graph.json and docs/graph.html
"""
import json, pathlib, re
from collections import Counter
from graphify.build import build_from_json
from graphify.cluster import cluster
from graphify.export import to_json, to_html
from graphify.validate import validate_extraction

ROOT = pathlib.Path(__file__).resolve().parents[1]
places = json.loads((ROOT / "app/data/places.json").read_text())
allometry = json.loads((ROOT / "app/data/allometry.json").read_text())
OPEN = "https://data.cityofnewyork.us/d/"
SRC = {
    "spaces": ("NYC Parks planting spaces", OPEN + "82zj-84is"),
    "heat": ("NYC Heat Vulnerability Index", OPEN + "4mhf-duep"),
    "schools": ("NYC school locations, 2019-20", OPEN + "a3nt-yts4"),
    "libraries": ("NYC library locations", OPEN + "feuq-due4"),
    "utd": ("USDA Urban Tree Database", "https://doi.org/10.2737/RDS-2016-0005"),
    "diversity": ("Santamour, Trees for Urban Planting", "https://www.agroforestry.org/the-overstory/144-overstory-126-trees-for-urban-planting-diversity-uniformity-and-common-sense"),
}
DOCS = {}                                        # pipeline/documents: one file per public document, one fact per line
for f in sorted((ROOT / "pipeline/documents").glob("*.md")):
    if f.stem != "README":
        head, body = f.read_text().split("\n\n", 1)
        DOCS[f.stem] = {**dict(line.split(": ", 1) for line in head.splitlines()), "facts": body.strip().splitlines()}
SRC |= {k: (d["name"], d["url"]) for k, d in DOCS.items()}
APPROVED = {"Acer rubrum": "Red maple", "Ginkgo biloba": "Ginkgo", "Gleditsia triacanthos var. inermis": "Thornless honeylocust",
            "Liquidambar styraciflua": "Sweetgum", "Platanus x acerifolia": "London planetree", "Quercus palustris": "Pin oak",
            "Quercus phellos": "Willow oak", "Quercus rubra": "Northern red oak", "Tilia tomentosa": "Silver linden",
            "Ulmus americana": "American elm", "Zelkova serrata": "Japanese zelkova"}
NOT_LISTED = {"Tilia cordata": "Littleleaf linden", "Pyrus calleryana": "Callery pear", "Acer platanoides": "Norway maple", "Fraxinus pennsylvanica": "Green ash"}

nodes, edges = {}, []
def node(i, label, kind, src):
    nodes.setdefault(i, {"id": i, "label": label, "file_type": "document" if kind == "source" else "concept",
                         "kind": kind, "source_file": SRC[src][0], "source_url": SRC[src][1]})
def edge(a, b, relation, fact, src, sure=True):
    edges.append({"source": a, "target": b, "relation": relation, "fact": fact, "confidence": "EXTRACTED" if sure else "INFERRED",
                  "confidence_score": 1.0 if sure else 0.8, "source_file": SRC[src][0], "source_url": SRC[src][1], "weight": 1.0})

for k, (label, _) in SRC.items():
    node("src_" + k, label, "source", k)
node("program", "Most heat-vulnerable neighborhoods first", "program", "requests")
node("rule_diversity", "No species over 10% of local trees", "rule", "diversity")
node("rule_list", "Parks approved species list", "rule", "standards")
node("rule_spacing", "20 to 30 ft between trees", "rule", "standards")
node("rule_site", "Forester site check", "rule", "standards")
node("empty", "Recorded as an empty planting space", "fact", "spaces")
node("shade", "Crown blocks 70 to 90% of summer sun", "fact", "cooling")
edge("rule_spacing", "rule_site", "part_of", "Street trees stand 20 to 30 ft apart, depending on the species.", "standards")
edge("rule_diversity", "src_diversity", "stated_in", "No more than 10% of local trees should be one species. That diversity means one pest cannot take out a whole street.", "diversity")
edge("rule_list", "src_standards", "stated_in", "Parks chooses the species, from its approved list.", "standards")

equations = {v["latin"] for v in allometry["species"].values()}
for latin, common in {**APPROVED, **NOT_LISTED}.items():
    i = "sp_" + re.sub(r"\W+", "_", latin.lower())
    node(i, common, "species", "standards")
    if latin in APPROVED:
        edge(i, "rule_list", "approved_by", f"{common} ({latin}) is on the Parks approved list.", "standards")
    else:
        edge(i, "rule_list", "not_approved_by", f"{common} ({latin}) is not on the Parks 2026 approved list.", "standards")
    assert latin.replace(" var. inermis", "") in equations
    edge(i, "src_utd", "sized_by", f"{common} growth was measured on street trees in Queens, so its future size is based on real trees.", "utd")
    edge(i, "shade", "gives", "A leafy crown lets through only 10 to 30% of the sun. We use 20%.", "cooling")
WHEN = {5: "the city's money for a tree in every viable spot by the end of 2027 is aimed at areas like this.", 4: "this area should come early in the city's planting order.",
        3: "this area sits in the middle of the city's planting order.", 2: "this area may wait longer for the city's planting crews.", 1: "this area may wait longest for the city's planting crews."}
for h, when in WHEN.items():
    node(f"heat_{h}", f"Heat vulnerability {h} of 5", "heat", "heat")
    edge(f"heat_{h}", "program", "ranked_for", f"Parks plants the most heat-vulnerable neighborhoods first, so {when}", "funding" if h > 3 else "requests", sure=False)
for z, h in sorted({(p["zip"], p["heat"]) for p in places if p["zip"]}):
    node("zip_" + z, "Zip code " + z, "zip", "heat")
    if h:
        edge("zip_" + z, f"heat_{h}", "rated", f"The city rates zip code {z} {h} out of 5 for heat vulnerability, where 5 is the worst.", "heat")
for p in places:
    src = "schools" if p["kind"] == "school" else "libraries"
    node("place_" + p["id"], p["name"], p["kind"], src)
    if p["zip"]:
        edge("place_" + p["id"], "zip_" + p["zip"], "located_in", f"{p['name']} is at {p['address']}, zip code {p['zip']}.", src)

for (hood, z), _ in sorted(Counter((p["hood"], p["zip"]) for p in places if p["hood"] and p["zip"]).items()):
    node("hood_" + re.sub(r"\W+", "_", hood.lower()), hood, "neighborhood", "schools")
    edge("hood_" + re.sub(r"\W+", "_", hood.lower()), "zip_" + z, "covers", f"Part of {hood} is in zip code {z}.", "schools", sure=False)

# The planting documents. A name that is already in the graph, such as a species, is reused, which is what joins them up.
LINE = re.compile(r"- (.+?) > (\w+)(\??) > (.+?): (.+)")
known = {n["label"]: i for i, n in nodes.items()}
def named(label, src):
    if label not in known:
        known[label] = "idea_" + re.sub(r"\W+", "_", label.lower())
        node(known[label], label, "idea", src)
    return known[label]
for k, d in DOCS.items():
    for line in d["facts"]:
        a, relation, guess, b, fact = LINE.fullmatch(line).groups()
        a, b = named(a, k), named(b, k)
        edge(a, b, relation, fact, k, sure=not guess)
        if not any(e["source"] == "src_" + k and e["target"] == a for e in edges):
            edge("src_" + k, a, "documents", d["short"] + ".", k)
pairs = Counter((e["source"], e["target"]) for e in edges)
assert not (twice := [p for p, n in pairs.items() if n > 1]), f"two facts join the same two things: {twice[:5]}"

data = {"nodes": list(nodes.values()), "edges": edges}
assert not (errs := validate_extraction(data)), errs[:3]
G = build_from_json(data, directed=True, dedup=False)
groups = cluster(G)
to_json(G, groups, str(ROOT / "app/data/graph.json"), force=True)
(ROOT / "docs").mkdir(exist_ok=True)
graph_file = ROOT / "app/data/graph.json"       # keep only what the app reads, so it loads quickly
g = json.loads(graph_file.read_text())
g["nodes"] = [{k: n[k] for k in ("id", "label", "kind", "community", "source_file", "source_url") if k in n and (k != "source_url" or n["kind"] == "source")} for n in g["nodes"]]
g["links"] = [{k: l[k] for k in ("source", "target", "relation", "fact", "confidence", "source_file")} for l in g["links"]]   # each link's address is on its source node
graph_file.write_text(json.dumps(g, separators=(",", ":")))
to_html(G, groups, str(ROOT / "docs/graph.html"))
print(G.number_of_nodes(), "nodes", G.number_of_edges(), "edges", len(groups), "groups;",graph_file.stat().st_size // 1000, "KB")
