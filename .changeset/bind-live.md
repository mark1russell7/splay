---
"@mark1russell7/splay": patch
---

The new entry `@mark1russell7/splay/bind-live` gives the source kind `live` for the bindings. A small config names a table, conditions, an order, a limit and a transport, and `liveBinding` makes a checked binding from it. `liveAdapter` follows the query through one function of the host. `pageApiOpen` makes that function from a page API with `collection(...).onSnapshot(...)`. The other entries do not change.
