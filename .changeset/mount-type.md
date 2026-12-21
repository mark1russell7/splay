---
"@mark1russell7/splay": patch
---

The entry `@mark1russell7/splay/catalog` has the types `Mount`, `MountInput` and `Mounted`: the contract between a host and the module of a component. A mount takes an element and `{ props, rows, emit, theme, logger?, telemetry? }`, and it gives `{ update(rows, props), destroy() }`. A record has the new optional field `text`, the address of a pure function that gives the words of the component for a search. `checkRecord` checks it, and the new function `wordsOf(record, load, props, rows)` loads it and gives the words.
