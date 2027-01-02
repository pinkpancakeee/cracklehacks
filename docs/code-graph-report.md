# Graph Report - cracklehacks  (2027-01-02)

## Corpus Check
- 21 files · ~22,265 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 3)

## Summary
- 233 nodes · 436 edges · 23 communities (13 shown, 10 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 26 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a3a79dba`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.js
- graph.py
- engine.test.js
- Shade
- buildTown
- update
- Shade Debt
- pick
- Ask
- city.js
- prebuild.mjs
- open
- Why
- boot
- documents/README.md

## God Nodes (most connected - your core abstractions)
1. `update()` - 16 edges
2. `Shade` - 16 edges
3. `open()` - 13 edges
4. `Ask` - 13 edges
5. `setupGraph()` - 11 edges
6. `arrive()` - 10 edges
7. `Why` - 10 edges
8. `sunFor()` - 9 edges
9. `plant()` - 8 edges
10. `buildScene()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `pick()` --calls--> `speciesNode()`  [EXTRACTED]
  app/app.js → app/why.js
- `open()` --calls--> `loadArea()`  [EXTRACTED]
  app/app.js → app/city.js
- `moveTo()` --calls--> `isLive()`  [EXTRACTED]
  app/app.js → app/places.js
- `list()` --calls--> `findAddress()`  [EXTRACTED]
  app/places.js → app/city.js
- `sunFor()` --calls--> `edt()`  [EXTRACTED]
  app/app.js → app/engine.js

## Import Cycles
- None detected.

## Communities (23 total, 10 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.06
Nodes (26): camera, COLS, COOL, destPin, dummy, FAINT_COOL, FAINT_HOT, graphView (+18 more)

### Community 2 - "engine.test.js"
Cohesion: 0.13
Nodes (14): HOME_RADIUS, REACH, Allometry, BASE_YEAR, evalEq(), EYE, PALETTE, PLANT_CM (+6 more)

### Community 3 - "Shade"
Cohesion: 0.16
Nodes (3): along(), Grid, Shade

### Community 4 - "buildTown"
Cohesion: 0.25
Nodes (8): addBuildings(), addRibbon(), addStreets(), buildTown(), forest(), shade(), showTrees(), randomHours()

### Community 5 - "update"
Cohesion: 0.24
Nodes (14): addStreetNames(), clock(), el(), grow(), pct(), plant(), proposal(), said() (+6 more)

### Community 6 - "Shade Debt"
Cohesion: 0.29
Nodes (6): Graphify, How it works, Run it, Shade Debt, Sources, What is real and what is estimated

### Community 7 - "pick"
Cohesion: 0.40
Nodes (5): clearTrees(), factItem(), flyTo(), pick(), removeTree()

### Community 8 - "Ask"
Cohesion: 0.12
Nodes (21): Ask, HOME, PLACES, plain(), QUIET, SAME, stem(), STOP (+13 more)

### Community 9 - "city.js"
Cohesion: 0.22
Nodes (19): buildScene(), clean(), dm(), emptySpots(), findAddress(), footprints(), loadArea(), query() (+11 more)

### Community 10 - "prebuild.mjs"
Cohesion: 0.19
Nodes (11): add(), areas, BORO, clean(), DATA, heat, hood(), inside() (+3 more)

### Community 11 - "open"
Cohesion: 0.21
Nodes (12): arrive(), buildingAt(), busy(), choose(), grab(), moveTo(), open(), paintRibbon() (+4 more)

### Community 12 - "Why"
Cohesion: 0.26
Nodes (4): BOROUGHS, speciesNode(), SRC, Why

### Community 13 - "boot"
Cohesion: 0.22
Nodes (9): boot(), frame(), middle(), resize(), showPlaces, showWalk(), startWalk(), stepWalk() (+1 more)

## Knowledge Gaps
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Shade` connect `Shade` to `app.js`, `engine.test.js`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `setupGraph()` (e.g. with `.about()` and `.answer()`) actually correct?**
  _`setupGraph()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0625 - nodes in this community are weakly interconnected._
- **Why does `setupGraph()` connect `Ask` to `app.js`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Should `engine.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `Why` connect `Why` to `app.js`, `engine.test.js`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._
- **Should `Ask` be split into smaller, more focused modules?**
  _Cohesion score 0.11742424242424243 - nodes in this community are weakly interconnected._