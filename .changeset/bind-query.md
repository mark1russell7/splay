---
"@mark1russell7/splay": patch
---

The new entry `@mark1russell7/splay/bind-query` gives a step runner for the bindings: `queryStep({ filters })` runs a query of `query/1` on the rows of a part. A condition reads a field of the page state with `{ $state: name }`, and a field with the value `null` removes its condition. `checkQueryStep` checks a program with no rows, and gives the columns of its result. The entry needs the optional peer dependency `@mark1russell7/coeval`. The other entries do not change.
