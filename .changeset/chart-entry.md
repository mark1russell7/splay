---
"@mark1russell7/splay": patch
---

Add the entry `@mark1russell7/splay/chart`: a chart document in the format `chart/1`. A chart has a title, a binding of the entry `/bind`, formula columns, a viewer with its options and limit lines. `checkChart` checks a document and names the path of the first bad field. With a catalog, it also checks the viewer and its options. `proposeCharts` gives the charts that fit the fields of a source. `chartOfChoice` changes an older chart choice (kind, x, y and series) into a chart document, and `choiceOfChart` gives the choice back. The entry does no I/O. The root entry keeps zero dependencies.
