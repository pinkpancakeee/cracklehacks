# Shade Debt

**Which walks in New York are dangerously sunny, and which empty tree spots would fix them first?**

Shade Debt is a 3D shadow map of New York City streets. Pick a school, library or address in any borough, or drag the pin to any spot. Drag the sun across a summer day, plant trees in spots the city already lists as empty, take them out again, jump 20 years ahead, and walk the route at street level. Then turn the result into a proposal for the city.

New York no longer takes requests for single street trees, and it has funded a tree in every viable spot in the most heat-vulnerable areas by the end of 2027. So the useful question is no longer "can we have a tree?" but "which spots should come first?"

## Run it

```
python3 -m http.server -d app 8000     # then open http://localhost:8000
npm test                               # Node 22 or newer, nothing to install
```

The app opens about 700 metres around one place at a time. It gets that area in one of two ways:

- **Live.** The browser reads NYC Open Data directly, with no key and no server of ours. Any address works. This needs a host that lets the page reach `data.cityofnewyork.us`, such as your own computer or GitHub Pages. `index.html` and `.nojekyll` in this folder are there for GitHub Pages, which serves the `main` branch as it is.
- **Ready-made.** 30 schools, six in each borough, are saved in `app/data/areas`, so they open anywhere, even where outside requests are blocked.

Rebuild the saved data:

```
node pipeline/prebuild.mjs             # the list of places and the 30 areas
pip install graphifyy && python3 pipeline/graph.py    # app/data/graph.json and docs/graph.html
```

## How it works

| Part | File | What it does |
|---|---|---|
| City data | `app/city.js` | Reads buildings, trees, empty spots, streets and homes around any point in the city |
| Choosing a place | `app/places.js` | City map and search over 2,146 public schools and libraries, plus addresses |
| Sidewalk network | `app/city.js` | Turns street centerlines into two sidewalks each, joined at corners and crosswalks |
| Sun and shadows | `app/engine.js` | Sun position, then building and tree shadows at every 3 metres of sidewalk |
| Walks | `app/engine.js` | Shortest sidewalk route from every home within 600 m to the chosen place |
| Tree growth | `app/data/allometry.json` | USDA equations measured on street trees in Queens |
| Tree picker | `app/engine.js` | Tries every empty spot with every allowed species, keeps the one that removes the most sun from the most walkers, updates the shade, repeats |
| 3D map | `app/app.js` | three.js |

The picker looks 20 years ahead with today's young trees already grown, so it does not spend a tree where a sapling will soon do the job.

### Graphify

Graphify is in the app, in the build and in how we work on the code.

- **A graph of the city's rules.** `pipeline/graph.py` uses Graphify's library to build, check and group a knowledge graph of 2,637 things: schools, libraries, neighborhoods, zip codes, heat ratings, species, planting rules and their sources. The rules and species facts come from eight public documents, written up one fact per line in [`pipeline/documents`](pipeline/documents). Claude read the documents and wrote those lines, so rebuilding the graph needs no model and no key.
- **"Why this tree, here?"** When a place opens, `app/why.js` joins that area's empty spots and tree counts onto the graph. Click a tree and the app walks from that spot to the reasons for it, or to the rule that stops another species.
- **"Ask the graph."** `app/ask.js` matches a question to things in the graph and returns the facts, or the path that joins them. Ask "Is ginkgo OK under power lines?" and it goes from ginkgo, to large trees, to overhead wires. No model runs, so it cannot make up an answer, and it says so when the graph has nothing. `app/graphview.js` draws the graph so you can click through it.
- **Sources and certainty.** Every fact links to its source and keeps Graphify's tag: `EXTRACTED` (read from the source) or `INFERRED` (worked out from it).
- **From the command line.** Graphify's own tools read the same file:

```
graphify query "Which trees can take road salt?" --graph app/data/graph.json
graphify path "Callery pear" "Parks approved species list" --graph app/data/graph.json
```

- **For the code.** `docs/code-graph.html` is Graphify's map of this repository and `docs/code-graph-report.md` is its report. `docs/graph.html` is Graphify's own view of the city graph.

## What is real and what is estimated

- **From records:** building outlines and heights, living street trees with species and trunk size, empty planting spots, homes per lot.
- **Estimated:** tree height and crown size; 80% of sun blocked by a leafy crown (the EPA gives 70 to 90%); walking speed of 1.2 m/s; every planted tree survives.
- **Not known:** how many people walk, or from where. We count one walk per home. School dismissal time is not in the data, so 3 PM is our choice.
- **Not checked:** wires, signs, driveways, buried pipes, hills. A Parks forester has to confirm each spot.
- The list of schools is from 2019-20, so a few may have moved or closed.
- The opening walk is the one that 25 new trees would help most, not a typical one.

## Sources

- NYC Open Data: [tree points](https://data.cityofnewyork.us/d/hn5i-inap), [planting spaces](https://data.cityofnewyork.us/d/82zj-84is), [building footprints](https://data.cityofnewyork.us/d/5zhs-2jue), [centerline](https://data.cityofnewyork.us/d/inkn-q76z), [sidewalks](https://data.cityofnewyork.us/d/52n9-sdep) (checks only), [PLUTO](https://data.cityofnewyork.us/d/64uk-42ks), [heat vulnerability](https://data.cityofnewyork.us/d/4mhf-duep), [schools](https://data.cityofnewyork.us/d/a3nt-yts4), [libraries](https://data.cityofnewyork.us/d/feuq-due4), [neighborhoods](https://data.cityofnewyork.us/d/9nt8-h7nd)
- McPherson, van Doorn and Peper (2016), [Urban Tree Database](https://doi.org/10.2737/RDS-2016-0005), public domain. Numbers transcribed by way of [kkysen/sunlight](https://github.com/kkysen/sunlight) and [OpenTreeMap](https://github.com/OpenTreeMap/otm-core).
- [NYC Parks Tree Planting Standards 2026](https://www.nycgovparks.org/pagefiles/217/NYCP26245-Tree-Planting-Standards-04__6a63c0684bc8e.pdf), [NYC 311 on street tree planting](https://portal.311.nyc.gov/article/?kanumber=KA-01895), [Streetsblog NYC, April 2025](https://nyc.streetsblog.org/2025/04/30/arborcide-city-quietly-axes-street-tree-requests)
- [Parks species list](https://prd2.nycgovparks.org/trees/street-tree-planting/species-list), [tree care](https://www.nycgovparks.org/trees/tree-care/water), [tree maintenance](https://www.nycgovparks.org/trees/tree-care/maintenance), [planting process](https://www.nycgovparks.org/trees/street-tree-planting/steps)
- [US EPA, Trees and Vegetation](https://www.epa.gov/sites/default/files/2017-05/documents/reducing_urban_heat_islands_ch_2.pdf); Santamour, [Trees for Urban Planting](https://www.agroforestry.org/the-overstory/144-overstory-126-trees-for-urban-planting-diversity-uniformity-and-common-sense)
- Built with [three.js](https://threejs.org) (MIT, in `app/vendor`), [Graphify](https://github.com/Graphify-Labs/graphify), the Overpass font, and Claude Code.
