---
"@mark1russell7/splay": patch
---

Add the entry `@mark1russell7/splay/bind`: a binding maps a source of rows to a shape as data. `checkBinding` checks a binding document, `bindRows` maps and checks the rows and names the source field of a mismatch, `proposeBindings` gives the bindings that the fields of a source can fill, and `bindOnce` and `bindLive` read a source through an adapter of the host. The entry `/shapes` gets the shapes `sequence`, `figures`, `options` and `text`, and a part can limit the count of its rows with `minRows` and `maxRows`. The root entry keeps zero dependencies.
