"""Build the knowledge graph behind "why this tree, here?" with Graphify.

Every planting spot, species, rule and source becomes a node. Each edge carries a plain sentence, a link
to where it came from, and Graphify's confidence tag: EXTRACTED (read from the source) or INFERRED (worked out by us).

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
scene = json.loads((ROOT / "app/data/scene.json").read_text())
OPEN = "https://data.cityofnewyork.us/d/"
SRC = {
    "spaces": ("NYC Parks planting spaces", OPEN + "82zj-84is"),
    "trees": ("NYC Parks tree points", OPEN + "hn5i-inap"),
    "standards": ("NYC Parks tree planting standards 2026", "https://www.nycgovparks.org/pagefiles/217/NYCP26245-Tree-Planting-Standards-04__6a63c0684bc8e.pdf"),
    "utd": ("USDA Urban Tree Database", "https://doi.org/10.2737/RDS-2016-0005"),
    "cycle": ("NYC 311: street tree planting", "https://portal.311.nyc.gov/article/?kanumber=KA-01895"),
    "priority": ("Streetsblog NYC, April 2025", "https://nyc.streetsblog.org/2025/04/30/arborcide-city-quietly-axes-street-tree-requests"),
    "diversity": ("Santamour, Trees for Urban Planting", "https://www.agroforestry.org/the-overstory/144-overstory-126-trees-for-urban-planting-diversity-uniformity-and-common-sense"),
    "epa": ("US EPA, Trees and Vegetation", "https://www.epa.gov/sites/default/files/2017-05/documents/reducing_urban_heat_islands_ch_2.pdf"),
}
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
node("program", "Plant every viable spot by the end of 2027", "program", "priority")
node("neighborhood", "East Flatbush", "place", "priority")
node("no_requests", "No tree requests from residents", "program", "cycle")
node("rule_diversity", "No species over 10% of local trees", "rule", "diversity")
node("rule_list", "Parks approved species list", "rule", "standards")
node("rule_spacing", "20 to 30 ft between trees", "rule", "standards")
node("rule_site", "Forester site check", "rule", "standards")
node("empty", "Recorded as an empty planting space", "fact", "spaces")
node("shade", "Crown blocks 70 to 90% of summer sun", "fact", "epa")
edge("neighborhood", "program", "named_in", "East Flatbush is one of the heat-vulnerable areas the city has funded for a tree in every viable spot by the end of 2027.", "priority")
edge("no_requests", "program", "explains", "Parks no longer takes requests for single street trees, so evidence about order and location is what residents can offer.", "cycle")
edge("rule_site", "rule_spacing", "checks", "A forester still has to check stop signs (30 ft), streetlights (25 ft), corners (40 ft), driveways (7 ft) and buried pipes.", "standards")
edge("rule_diversity", "src_diversity", "stated_in", "No more than 10% of one species, so one pest cannot take out a whole street.", "diversity")
edge("rule_list", "src_standards", "stated_in", "Parks chooses the species, from its approved list.", "standards")

total = len(scene["trees"])
count = Counter()
for t in scene["trees"]:
    latin = scene["species"][t[3]][0]
    for s in [*APPROVED, *NOT_LISTED]:
        if latin.startswith(s.replace(" var. inermis", "")):
            count[s] += 1
equations = {v["latin"] for v in scene["allometry"]["species"].values()}
for latin, common in {**APPROVED, **NOT_LISTED}.items():
    i, n = "sp_" + re.sub(r"\W+", "_", latin.lower()), count[latin]
    node(i, common, "species", "standards")
    if latin in APPROVED:
        edge(i, "rule_list", "approved_by", f"{common} ({latin}) is on the Parks approved list.", "standards")
    else:
        edge(i, "rule_list", "not_approved_by", f"{common} ({latin}) is not on the Parks 2026 approved list.", "standards")
    over = n / total > 0.1
    edge(i, "rule_diversity", "breaks" if over else "meets",
         f"{common} is {n / total:.0%} of the {total:,} living trees here" + (", already past the 10% limit." if over else ", so there is room for more."), "trees", sure=False)
    assert latin.replace(" var. inermis", "") in equations
    edge(i, "src_utd", "sized_by", f"{common} growth was measured on street trees in Queens, so its future size is based on real trees.", "utd")
    edge(i, "shade", "gives", "A leafy crown lets through only 10 to 30% of the sun. We use 20%.", "epa")
for s in scene["spaces"]:
    i = f"space_{s['id']}"
    node(i, f"{s['addr']} (space {s['id']})", "space", "spaces")
    when = f", last updated {s['updated']}" if s["updated"] else ""
    edge(i, "empty", "recorded_as", f"The city lists this exact spot as an empty street planting space (record {s['id']}{when}).", "spaces")
    edge(i, "rule_spacing", "meets", "No living tree is recorded within 20 ft.", "trees", sure=False)
    edge(i, "neighborhood", "located_in", f"It sits in community board {s['cb'] % 100}, Brooklyn.", "spaces")

data = {"nodes": list(nodes.values()), "edges": edges}
assert not (errs := validate_extraction(data)), errs[:3]
G = build_from_json(data, directed=True, dedup=False)
groups = cluster(G)
to_json(G, groups, str(ROOT / "app/data/graph.json"), force=True)
(ROOT / "docs").mkdir(exist_ok=True)
to_html(G, groups, str(ROOT / "docs/graph.html"))
print(G.number_of_nodes(), "nodes", G.number_of_edges(), "edges", len(groups), "groups;", {k: f"{v/total:.0%}" for k, v in count.items()})
