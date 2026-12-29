// Tests of the scroll of a list at its two ends while a person drags. The page, its window and its frames are plain objects of Node.js.
import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { EDGE_PX, EDGE_SPEED, edgeSpeed, startDrag, type DragPoint } from "../kit-drag.js";

const HIGH = 800;
/** The time in ms between two frames. */
const FRAME = 20;

describe("the speed at the ends of a list", () => {
  it("is zero in the middle, and rises to the largest speed at each end", () => {
    const at = (y: number): number => edgeSpeed(y, 0, HIGH);
    expect([at(HIGH / 2), at(EDGE_PX), at(HIGH - EDGE_PX)]).toEqual([0, 0, 0]);
    expect([at(0), at(HIGH), at(HIGH - EDGE_PX / 2)]).toEqual([-EDGE_SPEED, EDGE_SPEED, EDGE_SPEED / 2]);
    expect(at(-40)).toBe(-EDGE_SPEED);
  });

  it("is zero below the list, and goes to the nearer end of a list that is lower than its two bands", () => {
    expect(edgeSpeed(601, 0, 600)).toBe(0);
    expect([Math.sign(edgeSpeed(10, 0, 80)), Math.sign(edgeSpeed(70, 0, 80))]).toEqual([-1, 1]);
  });

  it("is never larger than the largest speed, and does not fall while the pointer goes down (property)", async () => {
    const y = fc.double({ min: -100, max: HIGH, noNaN: true });
    await fc.assert(
      fc.property(y, y, (one, two) => {
        const [low, high] = [edgeSpeed(Math.min(one, two), 0, HIGH), edgeSpeed(Math.max(one, two), 0, HIGH)];
        expect(Math.max(Math.abs(low), Math.abs(high))).toBeLessThanOrEqual(EDGE_SPEED);
        expect(high).toBeGreaterThanOrEqual(low);
      }),
    );
  });
});

/** A box that scrolls, with a place from 0 to `most`. */
class Box {
  scrollTop = 0;
  scrollHeight = 2000;
  clientHeight = 400;
  parentElement: Box | null = null;
  readonly most = 1000;
  scrollBy({ top }: { top: number }): void { this.scrollTop = Math.max(0, Math.min(this.most, this.scrollTop + top)); }
  getBoundingClientRect(): { top: number; bottom: number } { return { top: 100, bottom: 500 }; }
}

describe("a drag near the end of a list", () => {
  let page: Box, body: Box, list: Box, row: Box;
  let win: EventTarget;
  let frames: Map<number, (time: number) => void>;
  let overflow: string, cover: number | undefined, clock: number;
  let log: [DragPoint, boolean][];
  let ends: string[];
  let of: Box;

  beforeEach(() => {
    [page, body, list, row] = [new Box(), new Box(), new Box(), new Box()];
    [frames, overflow, cover, clock, log, ends] = [new Map(), "visible", undefined, 0, [], []];
    list.parentElement = body;
    row.parentElement = list;
    of = row;
    let next = 0;
    win = Object.assign(new EventTarget(), {
      innerHeight: HIGH, setTimeout, clearTimeout,
      requestAnimationFrame: (run: (time: number) => void) => { frames.set((next += 1), run); return next; },
      cancelAnimationFrame: (id: number) => void frames.delete(id),
      getComputedStyle: (el: unknown) => ({ overflowY: el === row ? "visible" : overflow }),
    });
    const source = Object.assign(new EventTarget(), {
      ownerDocument: { defaultView: win, createElement: () => ({ style: {}, remove: () => undefined }), body: Object.assign(body, { append: () => undefined }), scrollingElement: page },
    });
    Object.assign(row, { ownerDocument: source.ownerDocument });
    source.addEventListener("pointerdown", (event) => startDrag(event as PointerEvent, {
      label: "A row",
      scroll: { of: of as unknown as Element, cover: () => cover },
      move: (point, copy) => void log.push([point, copy]),
      drop: () => void ends.push("drop"),
      end: () => void ends.push("end"),
    }));
    press = (y) => void source.dispatchEvent(event("pointerdown", y));
  });
  let press: (y: number) => void;
  const event = (type: string, y: number, altKey = false): Event => Object.assign(new Event(type, { cancelable: true }), { button: 0, isPrimary: true, pointerId: 1, pointerType: "touch", clientX: 0, clientY: y, altKey, ctrlKey: false });
  const send = (type: string, y: number, alt = false): void => void win.dispatchEvent(event(type, y, alt));
  /** This function draws some frames. */
  const draw = (count: number): void => {
    for (let i = 0; i < count; i += 1) {
      const now = [...frames.values()];
      frames.clear();
      clock += FRAME;
      for (const run of now) run(clock);
    }
  };

  it("scrolls the page to its end, and gives the same point and the same copy again after each step", () => {
    press(400);
    send("pointermove", HIGH - 1, true);
    const before = log.length;
    draw(100);
    expect(page.scrollTop).toBe(page.most);
    expect(log.length).toBeGreaterThan(before);
    expect(log.at(-1)).toEqual([{ x: 0, y: HIGH - 1 }, true]);
    const atEnd = log.length;
    draw(20);
    expect(log.length).toBe(atEnd);
    send("pointermove", 1);
    draw(100);
    expect(page.scrollTop).toBe(0);
  });

  it("scrolls the nearest box that scrolls, at the ends of that box", () => {
    overflow = "auto";
    press(300);
    send("pointermove", 499);
    draw(20);
    expect([list.scrollTop > 0, page.scrollTop, body.scrollTop]).toEqual([true, 0, 0]);
  });

  it("scrolls the list when the page names the list itself", () => {
    overflow = "auto";
    of = Object.assign(list, { ownerDocument: (row as unknown as Element).ownerDocument });
    press(300);
    send("pointermove", 499);
    draw(20);
    expect([list.scrollTop > 0, page.scrollTop, body.scrollTop]).toEqual([true, 0, 0]);
  });

  it("does not scroll a box while the pointer is below it, also when the cover is lower", () => {
    overflow = "auto";
    press(300);
    send("pointermove", 600);
    draw(20);
    cover = 700;
    draw(20);
    expect(list.scrollTop).toBe(0);
  });

  it("scrolls the page while a mouse is below the window", () => {
    press(400);
    send("pointermove", HIGH + 50);
    draw(20);
    expect(page.scrollTop).toBeGreaterThan(0);
  });

  it("scrolls above a box that covers the last rows, and stays while the pointer is over the box", () => {
    cover = 500;
    press(300);
    send("pointermove", 600);
    draw(20);
    expect(page.scrollTop).toBe(0);
    send("pointermove", 490);
    draw(20);
    expect(page.scrollTop).toBeGreaterThan(0);
  });

  it("does not scroll at the start of a drag in the band, until the pointer goes nearer to the end", () => {
    press(HIGH - 20);
    send("pointermove", HIGH - 30);
    draw(20);
    expect(page.scrollTop).toBe(0);
    send("pointermove", HIGH - 10);
    draw(20);
    expect(page.scrollTop).toBeGreaterThan(0);
  });

  it("scrolls by the time and not by the count of the frames, and a slow frame makes no jump", () => {
    press(400);
    send("pointermove", HIGH);
    draw(1);
    clock += 10_000;
    draw(1);
    expect(page.scrollTop).toBe(EDGE_SPEED * 0.05);
  });

  it.each([["the drop", "pointerup", ["drop", "end"]], ["a lost pointer", "pointercancel", ["end"]]])("stops with %s", (_name, type, expected) => {
    press(400);
    send("pointermove", HIGH - 1);
    draw(5);
    send(type, HIGH - 1);
    const at = page.scrollTop;
    expect(at).toBeGreaterThan(0);
    draw(20);
    expect([page.scrollTop, frames.size, ends]).toEqual([at, 0, expected]);
  });
});
