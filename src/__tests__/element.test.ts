/** The tests of the entry `/element`: a component of the mount contract as a custom element, on a fake page. */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { defineMount, MOUNT_ERROR_EVENT, type MountElementOptions } from "../element.js";
import { component, fakePage, records, type Props, type TagElement } from "./mount-fixtures.js";

/** This function waits for the update that the element does after the code that runs now. */
const settled = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

function setup(options?: MountElementOptions) {
  const made = component();
  const browser = fakePage();
  defineMount(browser.page, "x-flow", made.mount, options);
  return { ...made, ...browser, el: browser.make("x-flow") };
}

const errorsOf = (el: TagElement): unknown[] => el.events.filter(({ type }) => type === MOUNT_ERROR_EVENT).map(({ detail }) => (detail as { phase: string }).phase);

describe("defineMount", () => {
  it("draws at once when the element enters the page, and not before", () => {
    const { el, put, calls } = setup();
    el.props = { label: "a" };
    el.rows = [1, 2];
    expect(calls).toEqual([]);
    put(el);
    expect(el.text).toBe("a:1,2:light");
    expect(calls).toEqual(["mount"]);
  });

  it("gives one update for many writes in one task", async () => {
    const { el, put, calls } = setup();
    put(el);
    el.props = { label: "a" };
    el.rows = [1];
    el.rows = [2];
    expect(calls).toEqual(["mount"]);
    await settled();
    expect(calls).toEqual(["mount", "update"]);
    expect(el.text).toBe("a:2:light");
  });

  it("reads the attributes as JSON, and names an attribute that is not JSON", async () => {
    const log = records();
    const { el, put, write } = setup({ logger: log.logger });
    write(el, "props", '{"label":"a"}');
    write(el, "rows", "[3]");
    put(el);
    expect(el.text).toBe("a:3:light");
    write(el, "rows", "[3");
    await settled();
    expect(el.text).toBe("a:3:light");
    expect(errorsOf(el)).toEqual(["attribute"]);
    expect(log.warnings.map(({ attributes }) => attributes)).toEqual([{ attribute: "rows", tag: "x-flow" }]);
    write(el, "rows", null);
    await settled();
    expect(el.text).toBe("a:-:light");
  });

  it("starts the component again for a new theme", async () => {
    let page: "light" | "dark" = "dark";
    const { el, put, write, calls } = setup({ theme: () => page });
    put(el);
    expect(el.text).toBe("-:-:dark");
    write(el, "theme", "light");
    await settled();
    expect(el.text).toBe("-:-:light");
    expect(calls).toEqual(["mount", "destroy", "mount"]);
    page = "light";
    write(el, "theme", "other");
    await settled();
    expect(calls).toHaveLength(3);
  });

  it("gives each event of a live component as an event of the element, and none after its end", async () => {
    const { el, put, take, emits } = setup();
    put(el);
    emits[0]?.("pick", { id: "a" });
    take(el);
    await settled();
    emits[0]?.("pick", { id: "b" });
    expect(el.events.map(({ type, detail }) => [type, detail])).toEqual([["pick", { id: "a" }]]);
    expect(el.text).toBeNull();
  });

  it("keeps the component in a move, and ends it when the element leaves the page", async () => {
    const { el, put, take, calls } = setup();
    put(el);
    take(el);
    put(el);
    await settled();
    expect(calls).toEqual(["mount"]);
    take(el);
    await settled();
    expect(calls).toEqual(["mount", "destroy"]);
    put(el);
    expect(calls).toEqual(["mount", "destroy", "mount"]);
  });

  it("takes a property that the page set before the tag was known", async () => {
    const { el, put } = setup();
    Object.defineProperty(el, "rows", { value: [7], configurable: true, enumerable: true, writable: true });
    put(el);
    expect(el.text).toBe("-:7:light");
    el.rows = [8];
    await settled();
    expect(el.text).toBe("-:8:light");
  });

  it("leaves the element empty after a failure, names the step, and starts again with new facts", async () => {
    const { el, put, take, live } = setup();
    for (const [fails, phase] of [["mount", "mount"], ["contract", "mount"], ["update", "update"]] as const) {
      el.events.length = 0;
      el.props = { label: "a" };
      if (fails === "update") put(el);
      el.props = { fails };
      if (fails !== "update") put(el);
      await settled();
      expect([el.text, live(), errorsOf(el)]).toEqual([null, 0, [phase]]);
      el.props = { label: "b" };
      await settled();
      expect([el.text, live()]).toEqual(["b:-:light", 1]);
      take(el);
      await settled();
    }
    el.events.length = 0;
    el.props = { fails: "destroy" };
    put(el);
    take(el);
    await settled();
    expect(errorsOf(el)).toEqual(["destroy"]);
  });

  it("shows two versions side by side under two tags, and a tag has one component", () => {
    const { page, make, put, mount } = setup();
    defineMount(page, "x-flow-2", mount);
    const [one, two] = [make("x-flow"), make("x-flow-2")];
    one.rows = [1];
    two.rows = [2];
    put(one);
    put(two);
    expect([one.text, two.text]).toEqual(["-:1:light", "-:2:light"]);
    expect(() => defineMount(page, "x-flow", mount)).toThrow("exists");
  });

  it("records a span and a duration for each step, with the type of an error", async () => {
    const log = records();
    const { el, put } = setup(log);
    put(el);
    el.props = { fails: "update" };
    await settled();
    const name = { "splay.component.name": "x-flow" };
    const failed = { ...name, "splay.component.phase": "update", "error.type": "RangeError" };
    expect(log.spans).toEqual([
      { name: "splay.component mount", attributes: { ...name, "splay.component.phase": "mount" }, exceptions: 0, ended: 1 },
      { name: "splay.component update", attributes: failed, code: 2, exceptions: 1, ended: 1 },
      { name: "splay.component destroy", attributes: { ...name, "splay.component.phase": "destroy" }, exceptions: 0, ended: 1 },
    ]);
    expect(log.points.map(({ name: metric, unit, attributes }) => [metric, unit, attributes])).toEqual(log.spans.map(({ attributes }) => ["splay.component.duration", "s", attributes]));
    expect(log.points.every(({ value }) => value >= 0 && value < 60)).toBe(true);
    expect(log.warnings).toEqual([{ message: "The update of the component x-flow failed: no update", attributes: failed }]);
  });

  it("has at most one live component, and it shows the last facts after any list of steps", async () => {
    const step = fc.oneof(
      fc.constantFrom("put", "take", "wait", "light", "dark" as const),
      fc.record({ rows: fc.array(fc.nat(9), { maxLength: 3 }) }),
      fc.record({ fails: fc.constantFrom<Props["fails"]>(undefined, "mount", "update", "destroy", "contract") }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 25 }), async (steps) => {
        const { el, put, take, write, live } = setup();
        for (const one of steps) {
          if (one === "put") el.isConnected || put(el);
          else if (one === "take") el.isConnected && take(el);
          else if (one === "wait") await settled();
          else if (typeof one === "string") write(el, "theme", one);
          else if ("rows" in one) el.rows = one.rows;
          else el.props = { label: "p", fails: one.fails };
          expect(live()).toBeLessThanOrEqual(1);
        }
        await settled();
        expect(live()).toBe(el.text === null ? 0 : 1);
        if (!el.isConnected) expect(el.text).toBeNull();
        // The last facts with no failure always show.
        el.props = { label: "end" };
        await settled();
        expect(el.text).toBe(el.isConnected ? `end:${el.rows?.join() ?? "-"}:${el.getAttribute("theme") ?? "light"}` : null);
      }),
      { seed: seedOf("splay element: steps"), numRuns: 300 },
    );
  });
});
