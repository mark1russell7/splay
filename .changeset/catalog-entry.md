---
"@mark1russell7/splay": patch
---

Add the entry `@mark1russell7/splay/catalog`: a catalog of view components that pages and replies pick from. A component record (version 1) is plain data. It has its shapes, the JSON Schema of its props, its events and its module under `/shared/`. It also has its order and its fit words with weights. `checkRecord` and `checkCatalog` give each problem with a JSON Pointer. `list`, `describe`, `rank` and `validate` read a catalog, and `resolveMajor` serves a block that names an older major. The dependency `@mark1russell7/optional` goes to `^1.7.0`, because only the entry `/catalog` imports its entry `/schema`. The root entry keeps zero dependencies.
