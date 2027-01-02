"""Turn the raw city data into one small 3D scene file: app/data/scene.json.

Coordinates are decimetres east (x) and north (y) of the school. Heights are decimetres.
"""
import json, math, pathlib, re, statistics
from collections import Counter, defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "pipeline/area.json").read_text())
KX, KY = 111320 * math.cos(math.radians(CFG["lat"])), 111132
FT = 0.3048
SIDEWALK_OFFSET = 2.2          # metres from curb to where people walk, just past the tree beds
MIN_SPACING = 20 * FT          # Parks standard: trees 20 to 30 ft apart
raw = lambda n: json.loads((ROOT / f"raw/{n}.json").read_text())
xy = lambda c: ((float(c[0]) - CFG["lon"]) * KX, (float(c[1]) - CFG["lat"]) * KY)
dm = lambda v: round(v * 10)
clean = lambda s: re.sub(r"\s+", " ", str(s or "").replace("\xa0", " ")).strip()

def buildings():
    out = []
    for b in raw("buildings"):
        h = float(b.get("height_roof") or 0) * FT
        if h < 2.2:
            continue
        for poly in b["the_geom"]["coordinates"]:
            ring = [xy(c) for c in poly[0]][:-1]
            # drop points that barely change the outline
            keep = []
            for i, p in enumerate(ring):
                a, c = ring[i - 1], ring[(i + 1) % len(ring)]
                area = abs((c[0]-a[0])*(p[1]-a[1]) - (c[1]-a[1])*(p[0]-a[0]))
                if area > 0.25 * max(1, math.dist(a, c)):
                    keep.append(p)
            if len(keep) < 3:
                continue
            out.append([dm(h), 1 if b["bin"] == CFG["bin"] else 0, [dm(v) for p in keep for v in p]])
    return out

def species_key(name, allo):
    """Which Queens-measured equation fits this species, and how good the match is."""
    latin = name.split(" - ")[0]
    words = [w for w in latin.split() if "'" not in w]
    binomial = " ".join(words[:3] if len(words) > 2 and words[1] == "x" else words[:2])
    for k, v in allo["species"].items():
        if v["latin"] in (binomial, words[0] if words else ""):
            return k, "species"
    if words and words[0] in allo["genus"]:
        return allo["genus"][words[0]], "genus"
    return "POOL", "average"

def trees(allo):
    names, rows = {}, []
    for t in raw("trees"):
        if t.get("tpstructure") != "Full" or t.get("tpcondition") == "Dead" or not t.get("dbh"):
            continue
        name = clean(t.get("genusspecies")) or "Unknown"
        if name not in names:
            names[name] = len(names)
        x, y = xy(t["location"]["coordinates"])
        rows.append([dm(x), dm(y), min(60, max(1, round(float(t["dbh"])))), names[name]])
    table = []
    for n in names:
        key, match = species_key(n, allo)
        latin, _, common = n.partition(" - ")
        table.append([latin, common or latin, key, match])
    return rows, table

def spaces(tree_rows):
    alive = [(t[0] / 10, t[1] / 10) for t in tree_rows]
    out, seen, dropped = [], [], Counter()
    for s in raw("spaces"):
        if s.get("psstatus") != "Empty" or s.get("pssite") != "Street":
            continue
        p = xy(s["geometry"]["coordinates"])
        if min(math.dist(p, a) for a in alive) < MIN_SPACING:
            dropped["too close to a living tree"] += 1
            continue
        if any(math.dist(p, a) < 2 for a in seen):
            dropped["duplicate record"] += 1
            continue
        seen.append(p)
        title = lambda v: clean(v).title()
        out.append({"id": int(s["objectid"]), "x": dm(p[0]), "y": dm(p[1]),
                    "addr": f'{clean(s.get("buildingnumber"))} {title(s.get("streetname"))}'.strip(),
                    "cross": " and ".join(v for v in (title(s.get("crossstreet1")), title(s.get("crossstreet2"))) if v),
                    "cb": int(float(s.get("communityboard") or 0)), "updated": (s.get("updateddate") or "")[:10]})
    return out, dropped

def sidewalk_graph():
    """City street centerlines become two sidewalks each, joined at corners and crosswalks."""
    nodes, segs = {}, []
    def node(p):
        k = (round(p[0], 1), round(p[1], 1))
        return nodes.setdefault(k, len(nodes))
    for s in raw("streets"):
        if s["rw_type"] != "1":
            continue
        for line in s["the_geom"]["coordinates"]:
            pts = [xy(c) for c in line]
            half = float(s.get("streetwidth") or 30) * FT / 2 + SIDEWALK_OFFSET
            segs.append({"a": node(pts[0]), "b": node(pts[-1]), "pts": pts, "o": half, "name": clean(s["full_street_name"])})
    pos = {i: k for k, i in nodes.items()}
    ends = defaultdict(list)                        # node -> (angle, seg, end)
    for i, s in enumerate(segs):
        for end, p, q in ((0, s["pts"][0], s["pts"][1]), (1, s["pts"][-1], s["pts"][-2])):
            ends[s["a"] if end == 0 else s["b"]].append((math.atan2(q[1]-p[1], q[0]-p[0]), i, end))
    corners, side, links = [], {}, []
    for n, inc in ends.items():
        inc.sort()
        px, py = pos[n]
        for j, (ang, i, end) in enumerate(inc):
            ang2, i2, end2 = inc[(j + 1) % len(inc)]
            o1, o2 = segs[i]["o"], segs[i2]["o"]
            gap = (ang2 - ang) % (2 * math.pi)
            if len(inc) == 1:                       # dead end: one corner on each side
                for sgn in (1, -1):
                    corners.append((px - sgn*math.sin(ang)*o1, py + sgn*math.cos(ang)*o1))
                    side[i, end, sgn] = len(corners) - 1
                links.append((len(corners) - 2, len(corners) - 1))
                break
            if math.sin(gap) > 0.25 or math.sin(gap) < -0.25:
                # where the left edge of this street meets the right edge of the next one
                t = (o2 + o1 * math.cos(gap)) / math.sin(gap)
                t = max(-25, min(25, t))
                c = (px + math.cos(ang)*t - math.sin(ang)*o1, py + math.sin(ang)*t + math.cos(ang)*o1)
            else:
                m, o = ang + gap / 2, (o1 + o2) / 2
                c = (px + math.cos(m)*o, py + math.sin(m)*o)
            corners.append(c)
            side[i, end, 1] = side[i2, end2, -1] = len(corners) - 1
        if len(inc) >= 3:
            for _, i, end in inc:
                links.append((side[i, end, 1], side[i, end, -1]))
    edges = []
    for i, s in enumerate(segs):
        for sgn in (1, -1):
            a, b = side[i, 0, sgn], side[i, 1, -sgn]
            mid = []
            for p, q, r in zip(s["pts"], s["pts"][1:], s["pts"][2:]):
                d = math.atan2(r[1]-p[1], r[0]-p[0])
                mid.append((q[0] - sgn*math.sin(d)*s["o"], q[1] + sgn*math.cos(d)*s["o"]))
            edges.append([a, b, 0, s["name"], [dm(v) for p in [corners[a], *mid, corners[b]] for v in p]])
    for a, b in links:
        edges.append([a, b, 1, "crossing", [dm(v) for p in (corners[a], corners[b]) for v in p]])
    return [[dm(x), dm(y)] for x, y in corners], edges

def streets():
    return [[dm(float(s.get("streetwidth") or 30) * FT), clean(s["full_street_name"]).title(), [dm(v) for c in line for v in xy(c)]]
            for s in raw("streets") if s["rw_type"] == "1" for line in s["the_geom"]["coordinates"]]

def homes():
    out = []
    for l in raw("lots"):
        units = int(float(l.get("unitsres") or 0))
        if units < 1 or not l.get("latitude"):
            continue
        x, y = xy((l["longitude"], l["latitude"]))
        if 0 < math.hypot(x, y) <= CFG["homeRadius"]:
            out.append([dm(x), dm(y), units, clean(l.get("address")).title()])
    return out

if __name__ == "__main__":
    allo = json.loads((ROOT / "pipeline/allometry.json").read_text())
    t, table = trees(allo)
    sp, dropped = spaces(t)
    nodes, edges = sidewalk_graph()
    scene = {"area": CFG, "buildings": buildings(), "species": table, "trees": t, "spaces": sp,
             "streets": streets(), "nodes": nodes, "edges": edges, "homes": homes(), "allometry": allo}
    out = ROOT / "app/data/scene.json"
    out.write_text(json.dumps(scene, separators=(",", ":")))
    print({k: len(v) for k, v in scene.items()}, "units", sum(h[2] for h in scene["homes"]), dict(dropped), f"{out.stat().st_size/1e6:.2f} MB")
    print("equation match", Counter(table[r[3]][3] for r in t))
