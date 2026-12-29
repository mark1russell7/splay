// Tests of the short entries of component records, and of the fields that a value has and its schema does not have.
import * as fc from "fast-check";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bareRecord, checkCatalog, list, rank, recordsOf, unknownFields, type RecordEntry } from "../catalog.js";

const module = { href: "/shared/kit/parts.js", export: "draw" };
const fill = (): { places: readonly string[]; module: typeof module } => ({ places: ["page"], module });

describe("the short entries of a catalog", () => {
  it("fills a record from its id and its hint, and checkCatalog accepts it", () => {
    const [bars] = recordsOf([{ id: "kit.tracker-bars", hint: "One bar for each group." }], { order: 100, fill });
    expect(bars).toEqual({
      id: "kit.tracker-bars",
      version: "1.0.0",
      kind: "frame",
      places: ["page"],
      title: "Tracker bars",
      hint: "One bar for each group.",
      icon: [],
      layer: "part",
      order: 100,
      accepts: [],
      props: { type: "object" },
      actions: [],
      module,
      fits: [{ words: ["tracker", "bars"], weight: 1 }],
      preview: { props: {} },
      tests: { fit: [{ props: {} }], misfit: [] },
    });
    expect(checkCatalog([bars])).toEqual({ tag: "ok", value: [bars] });
  });

  it("takes a field from the entry first, then from the host", () => {
    const records = recordsOf([{ id: "a", hint: "A.", title: "Own" }, { id: "b", hint: "B." }], { fill: ({ id }) => ({ ...fill(), title: `Host ${id}`, layer: "data" }) });
    expect(records.map(({ title, layer, order }) => [title, layer, order])).toEqual([["Own", "data", 0], ["Host b", "data", 1]]);
  });

  it("keeps a field of the host on the record, and bareRecord takes it out for the check", () => {
    const records = recordsOf([{ id: "a", hint: "A.", use: "For one number." }], { fill });
    expect(records[0]!.use).toBe("For one number.");
    expect(checkCatalog(records)).toMatchObject({ tag: "err", error: [{ pointer: "/0/use" }] });
    expect(checkCatalog(records.map(bareRecord))).toMatchObject({ tag: "ok" });
  });

  it("keeps the order of the entries and loses no entry, in the list and in the rank (property)", async () => {
    const entries: fc.Arbitrary<RecordEntry[]> = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,5}(-[a-z]{1,5}){0,2}$/), { maxLength: 12 }).map((ids) => ids.map((id) => ({ id: `kit.${id}`, hint: `The part ${id}.` })));
    await fc.assert(
      fc.property(entries, fc.nat({ max: 500 }), (given, order) => {
        const records = recordsOf(given, { order, fill });
        const ids = given.map(({ id }) => id);
        expect(checkCatalog(records)).toMatchObject({ tag: "ok" });
        expect(list(records).map(({ id }) => id)).toEqual(ids);
        expect(rank(records).map(({ id }) => id)).toEqual(ids);
      }),
    );
  });
});

describe("the unknown fields of a value", () => {
  const schema = {
    type: "object",
    properties: {
      unit: { type: "string" },
      names: { type: "object", additionalProperties: { type: "string" } },
      band: { type: "object", properties: { from: { type: "number" } } },
      rows: { type: "array", items: { type: "object", properties: { name: { type: "string" }, parts: { type: "array", items: { type: "object", properties: { value: { type: "number" } } } } } } },
    },
  };

  it("names each one with its place", () => {
    expect(unknownFields({ colour: "red", rows: [{ name: "A" }, { parts: [{ value: 1, hue: 2 }], nmae: "B" }], band: { from: 1, mid: 2 } }, schema)).toEqual(["colour", "rows 2, parts 1: hue", "rows 2: nmae", "band: mid"]);
  });

  it("gives no word for a good value, for the keys of a free map, for a value that is no object and for a schema with no properties", () => {
    expect(unknownFields({ unit: "GB", names: { any: "x" }, rows: [{ name: "A" }, 3, null] }, schema)).toEqual([]);
    for (const value of [null, 3, "text", [{ colour: 1 }]]) expect(unknownFields(value, schema)).toEqual([]);
    expect(unknownFields({ colour: 1 }, {})).toEqual([]);
  });

  it("gives no word for a field that the schema takes with no name, and still looks into its named fields", () => {
    const inner = { type: "object", properties: { size: { type: "number" } } };
    const open = { type: "object", properties: { labels: { type: "object", properties: { default: inner }, additionalProperties: { type: "string" } } } };
    expect(unknownFields({ labels: { default: { size: 1, sise: 2 }, fr: "y" } }, open)).toEqual(["labels, default: sise"]);
    const patterns = { type: "object", properties: { unit: { type: "string" } }, patternProperties: { "^x-": {} }, additionalProperties: false };
    expect(unknownFields({ "x-note": 1 }, patterns)).toEqual([]);
  });

  it("does not take a name of the prototype for a known field", () => {
    const flat = { type: "object", properties: { unit: { type: "string" } } };
    expect(unknownFields(JSON.parse('{ "constructor": 1, "__proto__": 2, "toString": 3 }'), flat)).toEqual(["constructor", "__proto__", "toString"]);
  });
});

describe("an entry for the start of a page", () => {
  it.each(["records", "links", "chart-viewers", "kit-clock", "kit-drag"])("%s is one file: it imports only types", (name) => {
    const source = readFileSync(new URL(`../${name}.ts`, import.meta.url), "utf8");
    expect(source.match(/^(?:import(?! type )|export .* from ).*$/gm)).toBeNull();
  });
});
