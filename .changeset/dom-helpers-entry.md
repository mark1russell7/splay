---
"@mark1russell7/splay": patch
---

The new entry `/dom` has the small DOM helpers of a page in one file that imports nothing: `h`, `s`, `el`, `setAttrs`, `attrText`, `append`, `treeNode`, `isDarkPage`, `watchTheme` and `mounted`. The entry `/kit` gives the same functions as before, so no import changes. A host that serves the files of `dist/` by name now also serves `dom.js` in place of `kit-dom.js`.

`isDarkPage` takes a document as an option, for the theme of a frame. `treeNode` makes the elements of a tree that is data, and the children of a `foreignObject` are HTML.
