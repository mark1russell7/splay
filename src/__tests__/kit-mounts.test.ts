// Tests of the component records of the kit and of their mounts, with a fake document and a fake telemetry.
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkCatalog, checkRecordTests, rank, type Mount, type MountInput } from "../catalog.js";
import * as kit from "../kit.js";
import { FakeEl, fakePage, fakeTelemetry } from "./kit-fixtures.js";

const { choiceMount, KIT_ACTS, KIT_COMPONENTS, toggleMount } = kit;

beforeEach(() => {
  vi.stubGlobal("document", fakePage().document);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

type AnyMount = Mount<unknown, unknown, HTMLElement>;

/** This function mounts a control, and gives its element, its events and its handle. */
function show(mount: unknown, props: unknown, more: Partial<MountInput> = {}) {
  const el = new FakeEl("div");
  const events: [string, unknown][] = [];
  const made = (mount as AnyMount)(el as unknown as HTMLElement, { props, emit: (event, payload) => void events.push([event, payload]), theme: "light", ...more });
  return { el, events, made };
}

describe("the component records of the kit", () => {
  it("are a good catalog, and each record names a mount of the entry", () => {
    const checked = checkCatalog(KIT_COMPONENTS);
    expect(checked.tag === "err" ? checked.error : []).toEqual([]);
    const { exports } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { exports: Record<string, { import?: string }> };
    const files = Object.values(exports).map((entry) => entry.import);
    for (const record of KIT_COMPONENTS) {
      expect(files).toContain(record.module.href.replace("/shared/splay/", "./dist/"));
      expect(typeof (kit as unknown as Record<string, unknown>)[record.module.export]).toBe("function");
    }
  });

  it("pass their own fixtures, and draw each good one", () => {
    for (const record of KIT_COMPONENTS) {
      expect(checkRecordTests(record)).toEqual([]);
      for (const { props } of [record.preview, ...record.tests.fit]) {
        const { el, made } = show((kit as unknown as Record<string, unknown>)[record.module.export], props);
        expect((el.kids[0] as FakeEl).getAttribute("data-component")).toBe(record.id);
        made.destroy();
        expect(el.kids).toEqual([]);
      }
    }
  });

  it("are the first answer to the words switch and dropdown", () => {
    expect(rank(KIT_COMPONENTS, { words: ["switch", "sounds"] })[0]?.id).toBe("kit.toggle");
    expect(rank(KIT_COMPONENTS, { words: ["dropdown"] })[0]?.id).toBe("kit.choice-nodes");
  });
});

describe("the modules of the kit", () => {
  it("import only each other and the DOM helpers at run time, so a page loads the entry with no bundler", () => {
    const folder = new URL("../", import.meta.url);
    const names = readdirSync(folder).filter((name) => /^kit.*\.ts$/.test(name));
    expect(names).toContain("kit.ts");
    for (const name of names) {
      const text = readFileSync(new URL(name, folder), "utf8");
      const runtime = [...text.matchAll(/^(?:import|export) (?!type )[^;]*? from "([^"]+)";/gm)].map((match) => match[1]);
      expect(runtime.filter((from) => !/^\.\/(?:dom|kit-[\w-]+)\.js$/.test(from ?? ""))).toEqual([]);
    }
  });
});

describe("the mount of the toggle", () => {
  it("gives the asked state as an event, and takes the true state with no event and with the same switch", () => {
    const { el, events, made } = show(toggleMount, { label: "Sounds" });
    const button = el.querySelector("button.k-toggle") as FakeEl;
    button.fire("click");
    expect(events).toEqual([["change", { on: true }]]);
    made.update(null, { label: "Sounds", on: false, disabled: true });
    expect([el.querySelector("button.k-toggle") === button, button.getAttribute("aria-checked"), button.disabled, events.length]).toEqual([true, "false", true, 1]);
    made.update(null, { label: "Lights", on: true });
    expect([el.textContent, el.querySelector("button.k-toggle")?.getAttribute("aria-checked")]).toEqual(["Lights", "true"]);
  });
});

describe("the mount of the choice", () => {
  const options = [{ value: "new", label: "Newest" }, { value: "old", label: "Oldest" }];
  const boxOf = (el: FakeEl): FakeEl & { disabled: boolean; value: string } => el.kids[0] as FakeEl;

  it("gives the chosen value as an event, and takes new options and a new value with no event", () => {
    const { el, events, made } = show(choiceMount, { label: "Order", options, value: "old" });
    const box = boxOf(el);
    const nodes = box.kids[1] as FakeEl;
    expect(box.value).toBe("old");
    (nodes.kids[0] as FakeEl).fire("click");
    expect(events).toEqual([["change", { value: "new" }]]);
    made.update(null, { label: "Order", options, value: "old", disabled: true });
    expect([boxOf(el) === box, box.value, box.disabled, events.length]).toEqual([true, "old", true, 1]);
    made.update(null, { label: "Order", options });
    expect([box.value, box.disabled]).toEqual(["new", false]);
    made.update(null, { label: "Place", options });
    expect([boxOf(el) === box, (boxOf(el).kids[1] as FakeEl).getAttribute("aria-label")]).toEqual([false, "Place"]);
  });

  it("draws an empty choice for absent props", () => {
    const { el } = show(choiceMount, undefined);
    expect([boxOf(el).value, el.textContent]).toEqual(["", ""]);
  });
});

describe("the telemetry of the controls", () => {
  it("gives one point and one ended span for each act, with no word of the props", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const on = show(toggleMount, { label: "Secret words" }, { telemetry });
    (on.el.querySelector("button.k-toggle") as FakeEl).fire("click");
    const order = show(choiceMount, { label: "Secret name", options: [{ value: "a", label: "Secret a" }, { value: "b", label: "Secret b" }], fold: true }, { telemetry });
    const [face, nodes] = (order.el.kids[0] as FakeEl).kids as FakeEl[];
    face?.fire("click");
    (nodes?.kids[1] as FakeEl).fire("click");
    const acts = [["kit.toggle", "press"], ["kit.choice-nodes", "open"], ["kit.choice-nodes", "choose"]].map(([name, act]) => ({ "splay.component.name": name, "splay.kit.act": act }));
    expect(points).toEqual(acts.map((attributes) => ({ name: KIT_ACTS, value: 1, attributes })));
    expect(spans).toEqual(acts.map((attributes) => ({ name: `splay.kit ${attributes["splay.kit.act"]}`, attributes, ended: true })));
    expect(JSON.stringify([points, spans])).not.toMatch(/Secret/);
  });

  it("gives a warning for a fault of the telemetry, and the control still operates", () => {
    const warn = vi.fn();
    const telemetry = { tracer: { startSpan: () => { throw new TypeError("The tracer is gone."); } } };
    const { el, events } = show(toggleMount, { label: "Sounds" }, { telemetry, logger: { warn } });
    (el.querySelector("button.k-toggle") as FakeEl).fire("click");
    expect(events).toEqual([["change", { on: true }]]);
    expect(warn).toHaveBeenCalledExactlyOnceWith("The telemetry of a control failed.", { "splay.component.name": "kit.toggle", "splay.kit.act": "press", "error.type": "TypeError" });
  });
});
