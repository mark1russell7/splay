---
"@mark1russell7/splay": patch
---

The map of a part of a binding can read a nested value. The new optional field `paths` holds a JSON Pointer for each field of the shape that has no name in `fields`, for example `{ value: "/cost/usd" }`. A `SourceField` can have a `path`, and `proposeBindings` and `proposeCharts` put it into the map. `fields` keeps its meaning: a name is one key of the row.
