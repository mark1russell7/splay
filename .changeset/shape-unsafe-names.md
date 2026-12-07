---
"@mark1russell7/splay": patch
---

Fix: a part or a field of a shape with the name `__proto__` changed the prototype of the records that `checkShape` and `bindRows` give. `checkShapeDefinition`, `checkShape` and `checkBinding` now refuse the names `__proto__`, `constructor` and `prototype` for a part and for a field, with the path of the name. `checkBinding` refuses them also as a field name in the map of a part, and `proposeBindings` does not propose a shape that has one. The checks build each record with `Object.fromEntries`, and read only the own fields of a row: an optional field or part with a name of the prototype of a record, for example `valueOf` or `hasOwnProperty`, no longer fails or throws when the data does not have it. The name of a source field, of the key `from` and of an argument stays free, because it is data of the source.
