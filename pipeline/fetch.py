"""Download the New York City open data that Shade Debt uses, for one school.

    python pipeline/fetch.py            # writes raw/*.json
"""
import json, math, pathlib, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "pipeline/area.json").read_text())
LAT, LON = CFG["lat"], CFG["lon"]
RAW = ROOT / "raw"
DLAT, DLON = 800 / 111132, 800 / (111320 * math.cos(math.radians(LAT)))

def circle(col, r):
    return f"within_circle({col},{LAT},{LON},{r})"

SETS = {
    "trees": ("hn5i-inap", circle("location", 750)),
    "spaces": ("82zj-84is", circle("geometry", 700)),
    "buildings": ("5zhs-2jue", circle("the_geom", 760)),
    "streets": ("inkn-q76z", circle("the_geom", 850)),
    "sidewalks": ("52n9-sdep", circle("the_geom", 750)),
    "lots": ("64uk-42ks", f"latitude between {LAT-DLAT} and {LAT+DLAT} and longitude between {LON-DLON} and {LON+DLON}"),
}

def get(item):
    name, (dataset, where) = item
    q = urllib.parse.urlencode({"$where": where, "$limit": 50000})
    with urllib.request.urlopen(f"https://data.cityofnewyork.us/resource/{dataset}.json?{q}", timeout=120) as r:
        rows = json.load(r)
    (RAW / f"{name}.json").write_text(json.dumps(rows))
    return f"{name}: {len(rows)} rows from {dataset}"

if __name__ == "__main__":
    RAW.mkdir(exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        print("\n".join(pool.map(get, SETS.items())))
