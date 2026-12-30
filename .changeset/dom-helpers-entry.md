---
"@mark1russell7/splay": patch
---

The new entry `/dom` has the small DOM helpers of a page in one file that imports nothing. It has `h`, `s`, `el`, `setAttrs`, `attrText`, `append`, `treeNode`, `isDarkPage`, `watchTheme` and `mounted`. The entry `/kit` gives them too, so no import changes.

`isDarkPage` takes a document as an option, for the theme of a frame. `treeNode` makes the elements of a tree that is data.
