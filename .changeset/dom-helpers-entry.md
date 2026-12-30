---
"@mark1russell7/splay": patch
---

The new entry `/dom` has the small DOM helpers of a page in one file that imports nothing. It has `h`, `s`, `el`, `setAttrs`, `attrText`, `append`, `treeNode`, `isDarkPage`, `watchTheme` and `mounted`. The entry `/kit` gives the same functions as before, so no import changes. The file `dist/dom.js` replaces `dist/kit-dom.js`, for a host that serves the files by name.

`isDarkPage` takes a document as an option, for the theme of a frame. `treeNode` makes the elements of a tree that is data.
