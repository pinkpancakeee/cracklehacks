# Shade Debt

**Which walks to school are dangerously sunny, and which empty tree spots would fix them first?**

Shade Debt is a 3D shadow map of the streets around P.S. 109 in East Flatbush, Brooklyn. Drag the sun across a summer day, plant trees in spots the city already lists as empty, jump 20 years ahead, and walk the route at street level. Then turn the result into a proposal for the city.

New York no longer takes requests for single street trees, and it has funded a tree in every viable spot in heat-vulnerable areas, East Flatbush included, by the end of 2027. So the useful question is no longer "can we have a tree?" but "which spots should come first?"

## Run it

```
python3 -m http.server -d app 8000     # then open http://localhost:8000
npm test                               # Node 22 or newer, nothing to install
```

Rebuild the data, or move to another school by editing `pipeline/area.json` (some text in `app/` and `pipeline/graph.py` names this school and neighborhood):

```
python3 pipeline/fetch.py              # NYC Open Data, no key needed
python3 pipeline/build.py              # writes app/data/scene.json
pip install graphifyy && python3 pipeline/graph.py    # writes app/data/graph.json and docs/graph.html
```

## How it works

| Part | File | What it does |
|---|---|---|
| Sidewalk network | `pipeline/build.py` | Turns street centerlines into two sidewalks each, joined at corners and crosswalks |
| Sun and shadows | `app/engine.js` | Sun position, then building and tree shadows at every 3 metres of sidewalk |
| Walks | `app/engine.js` | Shortest sidewalk route from every home within 600 m to the school |
| Tree growth | `pipeline/allometry.json` | USDA equations measured on street trees in Queens |
| Tree picker | `app/engine.js` | Tries every empty spot with every allowed species, keeps the one that removes the most sun from the most walkers, updates the shade, repeats |
| 3D map | `app/app.js` | three.js |

The picker looks 20 years ahead with today's young trees already grown, so it does not spend a tree where a sapling will soon do the job.

### Graphify

- **Inside the app.** `pipeline/graph.py` uses Graphify's library to build a knowledge graph of every empty spot, species, planting rule and source. Click a tree and the app walks that graph to answer "why this tree, here?" and "why not another species?" Every answer links to its source and keeps Graphify's tag for what was read (`EXTRACTED`) and what was worked out (`INFERRED`). Open `docs/graph.html` to explore it.
- **For the code.** `docs/code-graph.html` is Graphify's map of this repository.

## What is real and what is estimated

- **From records:** building outlines and heights, living street trees with species and trunk size, empty planting spots, homes per lot.
- **Estimated:** tree height and crown size; 80% of sun blocked by a leafy crown (the EPA gives 70 to 90%); walking speed of 1.2 m/s; every planted tree survives.
- **Not known:** how many children walk, or from where. We count one walk per home. School dismissal time is not in the data, so 3 PM is our choice.
- **Not checked:** wires, signs, driveways, buried pipes, hills. A Parks forester has to confirm each spot.
- The opening walk is the one that 25 new trees would help most, not a typical one.

## Sources

- NYC Open Data: [tree points](https://data.cityofnewyork.us/d/hn5i-inap), [planting spaces](https://data.cityofnewyork.us/d/82zj-84is), [building footprints](https://data.cityofnewyork.us/d/5zhs-2jue), [centerline](https://data.cityofnewyork.us/d/inkn-q76z), [sidewalks](https://data.cityofnewyork.us/d/52n9-sdep) (checks only), [PLUTO](https://data.cityofnewyork.us/d/64uk-42ks)
- McPherson, van Doorn and Peper (2016), [Urban Tree Database](https://doi.org/10.2737/RDS-2016-0005), public domain. Numbers transcribed by way of [kkysen/sunlight](https://github.com/kkysen/sunlight) and [OpenTreeMap](https://github.com/OpenTreeMap/otm-core).
- [NYC Parks Tree Planting Standards 2026](https://www.nycgovparks.org/pagefiles/217/NYCP26245-Tree-Planting-Standards-04__6a63c0684bc8e.pdf), [NYC 311 on street tree planting](https://portal.311.nyc.gov/article/?kanumber=KA-01895), [Streetsblog NYC, April 2025](https://nyc.streetsblog.org/2025/04/30/arborcide-city-quietly-axes-street-tree-requests)
- [US EPA, Trees and Vegetation](https://www.epa.gov/sites/default/files/2017-05/documents/reducing_urban_heat_islands_ch_2.pdf); Santamour, [Trees for Urban Planting](https://www.agroforestry.org/the-overstory/144-overstory-126-trees-for-urban-planting-diversity-uniformity-and-common-sense)
- Built with [three.js](https://threejs.org) (MIT, in `app/vendor`), [Graphify](https://github.com/Graphify-Labs/graphify), the Overpass font, and Claude Code.
