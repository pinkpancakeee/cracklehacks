# Graph Report - cracklehacks  (2027-01-02)

## Corpus Check
- 10 files · ~12,370 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 2)

## Summary
- 144 nodes · 231 edges · 9 communities
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 12 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `156aa1cb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.js
- build.py
- engine.test.js
- Shade
- update
- el
- Shade Debt
- boot
- pick

## God Nodes (most connected - your core abstractions)
1. `Shade` - 16 edges
2. `update()` - 11 edges
3. `plant()` - 9 edges
4. `sunFor()` - 8 edges
5. `boot()` - 7 edges
6. `el()` - 6 edges
7. `pick()` - 6 edges
8. `proposal()` - 6 edges
9. `Allometry` - 6 edges
10. `Grid` - 5 edges

## Surprising Connections (you probably didn't know these)
- `sunFor()` --calls--> `edt()`  [EXTRACTED]
  app/app.js → app/engine.js
- `sunFor()` --calls--> `sunAt()`  [EXTRACTED]
  app/app.js → app/engine.js
- `plant()` --calls--> `randomHours()`  [EXTRACTED]
  app/app.js → app/engine.js

## Import Cycles
- None detected.

## Communities (9 total, 0 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.06
Nodes (27): camera, COLS, COOL, dummy, FAINT_COOL, FAINT_HOT, ground, HOT (+19 more)

### Community 1 - "build.py"
Cohesion: 0.08
Nodes (7): buildings(), homes(), sidewalk_graph(), spaces(), species_key(), trees(), get()

### Community 2 - "engine.test.js"
Cohesion: 0.14
Nodes (14): sunFor(), Allometry, BASE_YEAR, edt(), evalEq(), EYE, PALETTE, PLANT_CM (+6 more)

### Community 3 - "Shade"
Cohesion: 0.16
Nodes (3): along(), Grid, Shade

### Community 4 - "update"
Cohesion: 0.32
Nodes (8): clearTrees(), forest(), grow(), plant(), showWalk(), sizeForest(), update(), randomHours()

### Community 5 - "el"
Cohesion: 0.33
Nodes (7): addStreetNames(), clock(), el(), factItem(), pct(), proposal(), topMap()

### Community 6 - "Shade Debt"
Cohesion: 0.29
Nodes (6): Graphify, How it works, Run it, Shade Debt, Sources, What is real and what is estimated

### Community 7 - "boot"
Cohesion: 0.33
Nodes (6): boot(), choose(), frame(), resize(), stepWalk(), stopWalk()

### Community 8 - "pick"
Cohesion: 0.50
Nodes (4): flyTo(), pick(), reasons(), speciesNode()

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Shade` connect `Shade` to `app.js`, `engine.test.js`?**
  _High betweenness centrality (0.143) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `boot()` (e.g. with `app.js` and `frame()`) actually correct?**
  _`boot()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05714285714285714 - nodes in this community are weakly interconnected._
- **Why does `Grid` connect `Shade` to `engine.test.js`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Should `build.py` be split into smaller, more focused modules?**
  _Cohesion score 0.08143939393939394 - nodes in this community are weakly interconnected._
- **Why does `Allometry` connect `engine.test.js` to `Shade`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Should `engine.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13852813852813853 - nodes in this community are weakly interconnected._