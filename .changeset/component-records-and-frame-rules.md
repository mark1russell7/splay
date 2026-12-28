---
"@mark1russell7/splay": patch
---

A host moves its component records, its frames and its drags to this package with less code.

- The entry `/catalog` gets `recordsOf`, which makes records from short entries, `bareRecord` and `unknownFields`. The new entry `/records` has the same functions in one file that imports nothing.
- The new entry `/chart-viewers` has the records of five chart viewers, and the host names the module of each one.
- The new entry `/links` has `safeHref` and `dataHref`, which refuse a link address that runs a script.
- The entry `/frame` takes the rules of a frame as data: the option `rules` of `sandboxFrame` and `frameDocument` has the rights and the content policy. `CLOSED_FRAME_RULES` loads nothing. A load that a policy refuses is a fault of the frame. The counter `splay.frame.faults` tells it from an error of a script.
- The option `scroll` of a drag scrolls a list while the pointer is near its ends.
- The new entries `/kit-clock`, `/kit-drag` and `/kit-render` give a page the clock, the drag or the render record with no other control.
