import type { Machine } from "@mark1russell7/algebra";
import { HOLD_MS } from "../kit-drag.js";

/**
 * The drag with one pointer as a state machine of `@mark1russell7/algebra`.
 *
 * - The entry `/kit-drag` imports nothing, because a page can load it with no bundler. Thus the machine is the model of the tests, and not a part of the entry.
 * - The events `drag.*` are the calls that the options of a drag get, in their sequence.
 * - `far` is a move of `DRAG_START_PX` or more from the press, and `near` is a shorter move.
 * - The final states tell how a press ends. `released` is a press with no drag: a click, or a finger that scrolls the page.
 */
export const DRAG_MACHINE: Machine = {
  format: "mark1russell7.machine/1",
  id: "drag.pointer",
  title: "The drag with one pointer",
  layer: "self",
  version: "1",
  sources: [{ ref: "src/kit-drag.ts", rung: "implemented" }],
  states: {
    pressed: { initial: true, note: "The pointer is down, and it did not move far." },
    holding: { note: "A finger is down, and the time of the hold did not end." },
    held: { note: "The hold ended, and the finger did not move far." },
    dragging: {},
    released: { final: true },
    dropped: { final: true },
    chosen: { final: true, note: "A finger held and went up with no move." },
    stopped: { final: true },
  },
  events: {
    near: { kind: "rx" },
    far: { kind: "rx" },
    up: { kind: "rx" },
    lost: { kind: "rx", note: "The browser takes the pointer." },
    second: { kind: "rx", note: "A second pointer goes down." },
    escape: { kind: "rx" },
    "hold.end": { kind: "timer" },
    "drag.start": { kind: "app" },
    "drag.move": { kind: "app" },
    "drag.drop": { kind: "app" },
    "drag.held": { kind: "app" },
    "drag.end": { kind: "app" },
  },
  knobs: { hold: { key: "hold", scope: "drag", unit: "ms", default: HOLD_MS } },
  timers: { hold: { duration: { knob: "hold", unit: "ms" }, arms: ["enter:holding"], cancels: ["enter:released"], fires: "hold.end" } },
  transitions: [
    { id: "start", from: "pressed", on: "far", to: "dragging", emits: ["drag.start", "drag.move"] },
    { id: "click", from: ["pressed", "holding"], on: ["up", "lost", "second"], to: "released" },
    { id: "scroll", from: "holding", on: "far", to: "released", note: "The finger scrolls the page." },
    { id: "hold", from: "holding", on: "hold.end", to: "held", timer: "hold", emits: ["drag.start", "drag.move"] },
    { id: "shake", from: "held", on: "near", to: "held", emits: ["drag.move"] },
    { id: "leave", from: "held", on: "far", to: "dragging", emits: ["drag.move"] },
    { id: "choose", from: "held", on: "up", to: "chosen", emits: ["drag.held", "drag.end"] },
    { id: "move", from: "dragging", on: ["near", "far"], to: "dragging", emits: ["drag.move"] },
    { id: "drop", from: "dragging", on: "up", to: "dropped", emits: ["drag.drop", "drag.end"] },
    { id: "stop", from: ["held", "dragging"], on: ["lost", "second", "escape"], to: "stopped", emits: ["drag.end"] },
  ],
};
