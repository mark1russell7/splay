---
"@mark1russell7/splay": patch
---

`proposeBindings` reads a source description: the fields of one list of rows, one list with a hint of its row count (`one` or `many`) and the key of its rows, or a schema with more lists. A list of many rows gets no shape of one row. Each part of a proposal takes a different list, so a schema with a list of nodes and a list of edges gives a graph. A proposal has the new field `partChoices`. `proposeCharts` takes the same source description.
