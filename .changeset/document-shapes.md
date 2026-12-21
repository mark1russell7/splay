---
"@mark1russell7/splay": patch
---

The entry `@mark1russell7/splay/shapes` has four new shapes for documents: `board`, `room`, `geo-map` and `page`. A shape can have the new field `schema`, a JSON Schema for all of its data, and `checkShape` checks it after the fields. A field can have the new kind `json` for a nested value, and the new role `content`. The new function `shapeTables(shape, data)` gives the data of each shape as text tables. `proposeBindings` gives no proposal for a shape with a schema.
