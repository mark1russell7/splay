// Tests of the drag with one pointer. The page and its window are event targets of Node.js.
import { machineProblems, transitionOn } from "@mark1russell7/algebra";
import { realClock } from "@mark1russell7/algebra/clock";
import { runMachine } from "@mark1russell7/algebra/run";
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAG_START_PX, dragFrom, HOLD_MS, startDrag, type DragOptions } from "../kit-drag.js";
import { DRAG_MACHINE } from "./drag-machine.js";

interface Pointer {
  readonly x?: number;
  readonly y?: number;
  readonly id?: number;
  readonly button?: number;
  readonly primary?: boolean;
  readonly type?: string;
  readonly alt?: boolean;
  readonly key?: string;
}

/** This function makes an event with the fields of a pointer event. */
function pointer(type: string, { x = 0, y = 0, id = 1, button = 0, primary = true, type: pointerType = "mouse", alt = false, key }: Pointer = {}): PointerEvent {
  return Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, pointerId: id, button, isPrimary: primary, pointerType, altKey: alt, ctrlKey: false, key }) as unknown as PointerEvent;
}

let win: EventTarget & { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
let ghosts: { className: string; textContent: string; style: { transform?: string }; remove: () => void }[];
let source: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  win = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  ghosts = [];
  const page = {
    defaultView: win,
    createElement: () => {
      const ghost = { className: "", textContent: "", style: {}, remove: () => void ghosts.splice(ghosts.indexOf(ghost), 1) };
      return ghost;
    },
    body: { append: (ghost: (typeof ghosts)[number]) => void ghosts.push(ghost) },
  };
  source = Object.assign(new EventTarget(), { ownerDocument: page }) as unknown as HTMLElement;
});
afterEach(() => {
  vi.useRealTimers();
});

/** This function presses the source, and gives the log of the drag. */
function press(options: Partial<DragOptions> = {}, at: Pointer = {}): string[] {
  const log: string[] = [];
  const all: DragOptions = {
    label: "A row",
    start: () => log.push("start"),
    move: ({ x, y }, copy) => log.push(`move ${x},${y}${copy ? " copy" : ""}`),
    drop: ({ x, y }, copy) => log.push(`drop ${x},${y}${copy ? " copy" : ""}`),
    held: () => log.push("held"),
    end: () => log.push("end"),
    ...options,
  };
  source.addEventListener("pointerdown", (event) => startDrag(event as PointerEvent, all), { once: true });
  source.dispatchEvent(pointer("pointerdown", at));
  return log;
}

describe("the drag with one pointer", () => {
  it("starts at the distance, moves its box, and drops at the last point", () => {
    const log = press();
    win.dispatchEvent(pointer("pointermove", { x: DRAG_START_PX - 1 }));
    expect([log, ghosts.length]).toEqual([[], 0]);
    win.dispatchEvent(pointer("pointermove", { x: DRAG_START_PX }));
    expect(ghosts.map(({ className, textContent, style }) => [className, textContent, style.transform])).toEqual([["k-ghost", "A row", `translate(${DRAG_START_PX}px, 0px)`]]);
    win.dispatchEvent(pointer("pointerup", { x: 20, y: 5, alt: true }));
    expect(log).toEqual(["start", `move ${DRAG_START_PX},0`, "drop 20,5 copy", "end"]);
    expect(ghosts).toEqual([]);
  });

  it("is a click when the pointer does not move, and stops one click after a drop", () => {
    const log = press();
    win.dispatchEvent(pointer("pointerup"));
    expect(log).toEqual([]);
    const free = new Event("click", { cancelable: true });
    win.dispatchEvent(free);
    expect(free.defaultPrevented).toBe(false);
    press();
    win.dispatchEvent(pointer("pointermove", { x: 9 }));
    win.dispatchEvent(pointer("pointerup", { x: 9 }));
    const after = new Event("click", { cancelable: true });
    win.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(true);
  });

  it.each([
    ["Escape", () => pointer("keydown", { key: "Escape" })],
    ["a lost pointer", () => pointer("pointercancel")],
    ["a second finger", () => pointer("pointerdown", { id: 2 })],
  ])("gives no drop after %s", (_name, stop) => {
    const log = press();
    win.dispatchEvent(pointer("pointermove", { x: 9 }));
    win.dispatchEvent(stop());
    win.dispatchEvent(pointer("pointerup", { x: 9 }));
    expect(log).toEqual(["start", "move 9,0", "end"]);
    expect(ghosts).toEqual([]);
  });

  it.each(["mouse", "touch", "pen"])("gives the same drag for a %s, and no drop when that pointer is lost", (type) => {
    const drag = (end: string): string[] => {
      const log = press({}, { type, x: 2 });
      win.dispatchEvent(pointer("pointermove", { type, x: 12, y: 3 }));
      win.dispatchEvent(pointer("pointermove", { type, x: 30, y: 4 }));
      win.dispatchEvent(pointer(end, { type, x: 30, y: 4 }));
      expect(ghosts).toEqual([]);
      win.dispatchEvent(pointer("pointermove", { type, x: 60 }));
      win.dispatchEvent(pointer("pointerup", { type, x: 60 }));
      return log;
    };
    expect(drag("pointerup")).toEqual(["start", "move 12,3", "move 30,4", "drop 30,4", "end"]);
    expect(drag("pointercancel")).toEqual(["start", "move 12,3", "move 30,4", "end"]);
  });

  it("ends each start one time, with one drop at most and nothing left, for each order of the events (property)", async () => {
    const event = fc.record({
      name: fc.constantFrom("pointermove", "pointermove", "pointerup", "pointercancel", "pointerdown", "keydown", "wait"),
      x: fc.integer({ min: 0, max: 40 }), id: fc.constantFrom(1, 1, 1, 2),
    });
    await fc.assert(
      fc.property(fc.constantFrom("mouse", "touch", "pen"), fc.boolean(), fc.array(event, { maxLength: 12 }), (type, hold, events) => {
        const add = vi.spyOn(win, "addEventListener"), remove = vi.spyOn(win, "removeEventListener");
        const log = press(hold ? { hold: HOLD_MS } : {}, { type });
        for (const { name, x, id } of events) {
          if (name === "wait") vi.advanceTimersByTime(HOLD_MS);
          else win.dispatchEvent(pointer(name, { x, id, type, key: "Escape" }));
        }
        // The last events of each pointer: the browser takes the pointer, also after a press that did not drag.
        win.dispatchEvent(pointer("pointercancel", { type }));
        vi.runAllTimers();
        const count = (word: string): number => log.filter((line) => line.startsWith(word)).length;
        expect(count("end")).toBe(count("start"));
        expect(count("start")).toBeLessThanOrEqual(1);
        expect(count("drop") + count("held")).toBeLessThanOrEqual(count("start"));
        if (count("start") > 0) expect([log[0], log.at(-1)]).toEqual(["start", "end"]);
        expect(ghosts).toEqual([]);
        const left = add.mock.calls.filter(([name, run]) => !remove.mock.calls.some(([other, gone]) => other === name && gone === run)).map(([name]) => name);
        vi.restoreAllMocks();
        expect(left).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  it("ignores a second button, a second finger and the events of a different pointer", () => {
    for (const at of [{ button: 2 }, { primary: false }]) {
      const log = press({}, at);
      win.dispatchEvent(pointer("pointermove", { x: 30 }));
      expect(log).toEqual([]);
    }
    const log = press();
    win.dispatchEvent(pointer("pointermove", { x: 30, id: 7 }));
    expect(log).toEqual([]);
  });

  it("holds a finger before the drag, and a finger that moves first scrolls the page", () => {
    const early = press({ hold: HOLD_MS }, { type: "touch" });
    win.dispatchEvent(pointer("pointermove", { y: 40 }));
    vi.advanceTimersByTime(HOLD_MS);
    expect(early).toEqual([]);
    const held = press({ hold: HOLD_MS }, { type: "touch" });
    vi.advanceTimersByTime(HOLD_MS);
    win.dispatchEvent(pointer("pointerup"));
    expect(held).toEqual(["start", "move 0,0", "held", "end"]);
  });
});

describe("the drag as a state machine", () => {
  /** The place of the press, so that a move can go near it and far from it. */
  const AT = 20;
  /** The event of the browser for each event of the machine that a person or the browser makes. */
  const EVENTS = {
    near: () => pointer("pointermove", { x: AT + DRAG_START_PX - 1 }),
    far: () => pointer("pointermove", { x: AT - DRAG_START_PX }),
    up: () => pointer("pointerup", { x: AT }),
    lost: () => pointer("pointercancel"),
    second: () => pointer("pointerdown", { id: 2 }),
    escape: () => pointer("keydown", { key: "Escape" }),
  };

  it("has a correct document", () => {
    expect(machineProblems(DRAG_MACHINE)).toEqual([]);
  });

  it("makes the calls of the machine after each event, and takes each transition (property)", async () => {
    const taken = new Set<string>();
    const steps = fc.array(fc.constantFrom("wait" as const, "near" as const, "near" as const, "far" as const, "far" as const, "up" as const, "lost" as const, "second" as const, "escape" as const), { maxLength: 8 });
    await fc.assert(
      fc.property(fc.constantFrom("mouse", "touch", "pen"), fc.boolean(), steps, (type, hold, names) => {
        const log = press(hold ? { hold: HOLD_MS } : {}, { type, x: AT });
        const calls: string[] = [];
        const run = runMachine(DRAG_MACHINE, {
          clock: realClock,
          state: hold && type === "touch" ? "holding" : "pressed",
          onTransition: ({ from, on }) => {
            const step = transitionOn(DRAG_MACHINE, from, on);
            taken.add(step?.id ?? "none");
            calls.push(...(step?.emits ?? []).map((name) => name.replace("drag.", "")));
          },
        });
        for (const name of names) {
          if (name === "wait") vi.advanceTimersByTime(HOLD_MS);
          else {
            win.dispatchEvent(EVENTS[name]());
            run.send(name);
          }
          expect(log.map((line) => line.split(" ")[0])).toEqual(calls);
        }
        // A press that did not end leaves its timer and its listeners, and the next press has its own.
        win.dispatchEvent(EVENTS.lost());
        run.stop();
      }),
      { seed: seedOf("splay/kit-drag: the machine"), numRuns: 500 },
    );
    expect([...taken].sort()).toEqual(DRAG_MACHINE.transitions.map(({ id }) => id).sort());
  });
});

describe("the source of drags", () => {
  it("starts the drag that the page picks, and starts none after its end", () => {
    const log: string[] = [];
    const root = source;
    const stop = dragFrom(root, () => ({ label: "A row", start: () => log.push("start"), drop: () => log.push("drop") }));
    root.dispatchEvent(pointer("pointerdown"));
    win.dispatchEvent(pointer("pointermove", { x: 9 }));
    win.dispatchEvent(pointer("pointerup", { x: 9 }));
    expect(log).toEqual(["start", "drop"]);
    stop();
    root.dispatchEvent(pointer("pointerdown"));
    win.dispatchEvent(pointer("pointermove", { x: 9 }));
    expect(log).toEqual(["start", "drop"]);
  });

  it("stops the scroll of the page only while a finger drags", () => {
    dragFrom(source, () => ({ label: "A row", drop: () => undefined }));
    const scroll = (): boolean => { const event = new Event("touchmove", { cancelable: true }); source.dispatchEvent(event); return event.defaultPrevented; };
    source.dispatchEvent(pointer("pointerdown", { type: "touch" }));
    expect(scroll()).toBe(false);
    vi.advanceTimersByTime(HOLD_MS);
    expect(scroll()).toBe(true);
    win.dispatchEvent(pointer("pointerup"));
    expect(scroll()).toBe(false);
  });
});
