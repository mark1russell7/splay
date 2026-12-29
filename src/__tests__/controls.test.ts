import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CONTROL_KINDS, CONTROL_RULES, CONTROL_SHOWS, CONTROL_SIZES, checkControl, checkControls, costOfControls, type ControlRecord } from "../catalog.js";

// Sample records of the tests: a button, its main form, and two parts that one module makes. They are not in src.
const button: ControlRecord = {
  id: "button",
  class: "k-btn",
  size: "md",
  use: "Each action that is not the main action.",
  rules: ["state-in-control"],
  shows: ["action", "state"],
  state: ["aria-pressed", "disabled"],
  cost: { cssBytes: 400, scriptBytes: 0, renderMs: 0.2 },
};
const primary: ControlRecord = {
  id: "primary-button",
  class: "k-btn--primary",
  size: "md",
  kind: "primary",
  needs: ["button"],
  use: "The one main action of a group.",
  rules: ["primary-last", "one-primary", "whole-part"],
  shows: ["action"],
  state: ["disabled"],
  cost: { cssBytes: 100, scriptBytes: 0, renderMs: 0.3 },
};
const module = { href: "/shared/kit/filters.js", export: "filters" };
const open: ControlRecord = { id: "filter-button", class: "k-filter-btn", size: "sm", use: "It opens the filters.", rules: [], shows: ["count"], state: ["data-on"], module, cost: { cssBytes: 50, scriptBytes: 2000, renderMs: 0.5 } };
const remove: ControlRecord = { ...open, id: "filter-remove", class: "k-filter-x", rules: ["has-name"], shows: ["action"], state: [], cost: { cssBytes: 20, scriptBytes: 2000 } };
const KIT = [button, primary, open, remove];

/** This function gives the pointers of the problems of a result. */
const pointers = (result: ReturnType<typeof checkControl> | ReturnType<typeof checkControls>): string[] => (result.tag === "err" ? result.error.map((p) => p.pointer) : []);

describe("checkControl", () => {
  it("accepts a record, also after a trip through JSON", () => {
    for (const record of KIT) expect(checkControl(JSON.parse(JSON.stringify(record)))).toEqual({ tag: "ok", value: record });
  });

  it.each<[string, Record<string, unknown>, string[]]>([
    ["an id with a capital letter", { id: "Button" }, ["/id"]],
    ["a class with a dot", { class: ".k-btn" }, ["/class"]],
    ["two classes", { class: "k-btn k-big" }, ["/class"]],
    ["an unknown size", { size: "xl" }, ["/size"]],
    ["an unknown kind", { kind: "menu" }, ["/kind"]],
    ["an empty use", { use: " " }, ["/use"]],
    ["a rule that is not in the table", { rules: ["one-primary", "no-rule"] }, ["/rules/1"]],
    ["a rule with the name of an object method", { rules: ["toString"] }, ["/rules/0"]],
    ["a fact two times", { shows: ["action", "action"] }, ["/shows/1"]],
    ["a state that is not an attribute", { state: ["Aria Pressed"] }, ["/state/0"]],
    ["no list of states", { state: undefined }, ["/state"]],
    ["a part that needs itself", { needs: ["button"] }, ["/needs/0"]],
    ["a module of a different origin", { module: { href: "https://example.com/x.js", export: "x" } }, ["/module/href"]],
    ["a part of a byte", { cost: { cssBytes: 1.5, scriptBytes: 0 } }, ["/cost/cssBytes"]],
    ["bytes of a module that is not there", { cost: { cssBytes: 1, scriptBytes: 9 } }, ["/cost/scriptBytes"]],
    ["a render time below 0", { cost: { cssBytes: 1, scriptBytes: 0, renderMs: -1 } }, ["/cost/renderMs"]],
    ["an unknown field of the cost", { cost: { cssBytes: 1, scriptBytes: 0, paintMs: 1 } }, ["/cost/paintMs"]],
    ["an unknown field", { color: "red" }, ["/color"]],
    ["a function", { use: () => "x" }, ["/use"]],
  ])("refuses %s, with its pointer", (_, change, expected) => {
    expect(pointers(checkControl({ ...button, ...change }))).toEqual(expected);
  });

  it("refuses a value that is not a record", () => {
    for (const value of [null, 3, "x", []]) expect(pointers(checkControl(value))).toEqual([""]);
  });

  it("reads the rules of the host in the place of its own", () => {
    const record = { ...button, rules: ["wide-target"] };
    expect(pointers(checkControl(record))).toEqual(["/rules/0"]);
    expect(checkControl(record, { "wide-target": "A control is 44 px high on a phone." }).tag).toBe("ok");
  });
});

describe("checkControls", () => {
  it("accepts a list whose parts need one another", () => {
    expect(checkControls(KIT)).toEqual({ tag: "ok", value: KIT });
    expect(checkControls([primary, button]).tag).toBe("ok");
    expect(pointers(checkControls({}))).toEqual([""]);
  });

  it("refuses a second record with one id or one class", () => {
    expect(pointers(checkControls([button, { ...open, id: "button" }, { ...remove, class: "k-btn" }]))).toEqual(["/1/id", "/2/class"]);
  });

  it("refuses a record that needs a part that is not in the list", () => {
    expect(pointers(checkControls([open, primary]))).toEqual(["/1/needs/0"]);
  });
});

describe("costOfControls", () => {
  it("counts the bytes of a part one time and its render time for each control", () => {
    const cost = costOfControls(KIT, { button: 10, "primary-button": 1 });
    expect(cost).toEqual({ cssBytes: 500, scriptBytes: 0, renderMs: expect.closeTo(2.3, 9) as number, unmeasured: [] });
  });

  it("counts a shared module one time, and names a part with no render time", () => {
    expect(costOfControls(KIT, { "filter-button": 1, "filter-remove": 3 })).toEqual({ cssBytes: 70, scriptBytes: 2000, renderMs: 0.5, unmeasured: ["filter-remove"] });
  });

  it("gives no cost to an unknown id, a count of 0 and an empty page", () => {
    const none = { cssBytes: 0, scriptBytes: 0, renderMs: 0, unmeasured: [] };
    for (const counts of [{}, { button: 0 }, { other: 4 }]) expect(costOfControls(KIT, counts)).toEqual(none);
  });

  it("never gives a smaller cost for more controls", async () => {
    const counts = fc.record({ button: fc.nat(50), "primary-button": fc.nat(50), "filter-button": fc.nat(50), "filter-remove": fc.nat(50) });
    await fc.assert(
      fc.property(counts, fc.constantFrom(...KIT.map((record) => record.id)), (page, id) => {
        const less = costOfControls(KIT, page);
        const more = costOfControls(KIT, { ...page, [id]: (page[id as keyof typeof page] ?? 0) + 1 });
        return more.cssBytes >= less.cssBytes && more.scriptBytes >= less.scriptBytes && more.renderMs >= less.renderMs;
      }),
      { seed: 20261223 },
    );
  });
});

describe("the tables of the control records", () => {
  it("names each kind, size and fact one time, and each rule is a sentence", () => {
    for (const words of [CONTROL_KINDS, CONTROL_SIZES, CONTROL_SHOWS]) expect(new Set(words).size).toBe(words.length);
    for (const words of Object.values(CONTROL_RULES)) expect(words).toMatch(/^A.*\.$|^The.*\.$/);
  });
});
