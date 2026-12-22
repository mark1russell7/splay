---
"@mark1russell7/splay": patch
---

The entries `/shapes`, `/bind`, `/chart` and `/catalog` use the unsafe-key check of `@mark1russell7/optional/read` 1.8.0 in place of a local copy. Each check gives the same result and the same error.
