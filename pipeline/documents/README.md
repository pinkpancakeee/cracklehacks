# Planting documents, as facts for the graph

Each file covers one public document. Claude read the document and wrote its facts here in our own words, one per line, so no model or key is needed to rebuild the graph. `../graph.py` turns every line into two nodes and an edge, and Graphify builds, checks and groups the graph.

```
- thing > relation > thing: A plain sentence that answers a question.
```

Add `?` after the relation when the fact is worked out from the document instead of stated in it. To add a document, copy a file, change the four lines at the top, and run `python3 pipeline/graph.py`.
