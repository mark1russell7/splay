import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import type { Result } from "@mark1russell7/optional";
import type { Source, SourceField } from "../bind.js";
import type { Catalog, ComponentRecord } from "../catalog.js";
import { CHART_FORMAT, CHOICE_VIEWERS, chartOfChoice, checkChart, checkChoice, choiceOfChart, proposeCharts, type ChartChoice, type ChartDoc, type DecodeError, type Path } from "../chart.js";
import type { FieldKind, FieldRole } from "../shapes.js";

/** The parameters of each property: a seed from the name of the test, and the number of runs. */
const params = <T>(name: string): fc.Parameters<T> => ({ seed: seedOf(`splay chart: ${name}`), numRuns: 200 });

const docOf = <T>(result: Result<T, DecodeError>): T => {
  if (result.tag === "err") throw new Error(`expected a document, found the error at ${JSON.stringify(result.error.path)}: ${result.error.expected}`);
  return result.value;
};
const pathOf = <T>(result: Result<T, DecodeError>): Path => {
  if (result.tag === "ok") throw new Error("expected an error");
  return result.error.path;
};

// The sample viewers of the tests. They are not in src.
const viewer = (id: string, shapes: readonly string[], props: ComponentRecord["props"] = { type: "object" }, kind: ComponentRecord["kind"] = "chart", order = 10): ComponentRecord => ({
  id,
  version: "1.0.0",
  kind,
  places: ["page"],
  title: id,
  hint: `The viewer ${id}.`,
  icon: ["M1 1 L2 2"],
  layer: "chart",
  order,
  accepts: shapes.map((shape) => ({ shape })),
  props,
  actions: [],
  module: { href: `/shared/${id}.js`, export: "mount" },
  fits: [],
  preview: {},
  tests: { fit: [], misfit: [] },
});

const LINE = viewer("chart.line", ["time-series"], { type: "object", additionalProperties: false, properties: { slots: { type: "integer", minimum: 1, maximum: 4 }, unit: { type: "string" } } }, "chart", 20);
const BARS = viewer("chart.bars", ["categories"], { type: "object" }, "chart", 10);
const STRICT = viewer("chart.strict", ["time-series"], { type: "object", required: ["title"], properties: { title: { type: "string" } } }, "chart", 5);
const TABLE = viewer("table", ["time-series", "categories", "distribution"], { type: "object" }, "table", 1);
const CATALOG: Catalog = [LINE, BARS, STRICT, TABLE];

const COSTS: Source = { kind: "query", name: "costs" };

const LINE_DOC: ChartDoc = {
  format: CHART_FORMAT,
  title: "Cost by day",
  bind: { source: COSTS, shape: "time-series", map: { points: { fields: { time: "day", value: "cost per run", series: "team" } } } },
  compute: [{ name: "cost per run", program: { tag: "app", op: "divide", args: [{ tag: "ref", path: ["cost"] }, { tag: "ref", path: ["runs"] }] } }],
  view: { viewer: "chart.line", options: { slots: 2 } },
  limits: [{ value: 100, label: "Budget" }],
};

describe("checkChart", () => {
  it("accepts a chart document, with and without the catalog", () => {
    expect(docOf(checkChart(LINE_DOC))).toBe(LINE_DOC);
    expect(docOf(checkChart(LINE_DOC, { catalog: CATALOG }))).toBe(LINE_DOC);
  });

  it("accepts a document with no formula column, no options and no limit", () => {
    const { compute: _c, limits: _l, ...rest } = LINE_DOC;
    expect(checkChart({ ...rest, view: { viewer: "chart.line" } }, { catalog: CATALOG }).tag).toBe("ok");
  });

  it.each<[string, unknown, Path]>([
    ["a value that is not a record", [], []],
    ["a field that a chart does not have", { ...LINE_DOC, color: "red" }, ["color"]],
    ["another format", { ...LINE_DOC, format: "chart/2" }, ["format"]],
    ["a blank title", { ...LINE_DOC, title: " " }, ["title"]],
    ["a bad shape of the binding", { ...LINE_DOC, bind: { ...LINE_DOC.bind, shape: "pie" } }, ["bind", "shape"]],
    ["a required field of the binding with no source field", { ...LINE_DOC, bind: { ...LINE_DOC.bind, map: { points: { fields: { time: "day" } } } } }, ["bind", "map", "points", "fields", "value"]],
    ["a formula column list that is not an array", { ...LINE_DOC, compute: {} }, ["compute"]],
    ["a formula column with no name", { ...LINE_DOC, compute: [{ program: {} }] }, ["compute", 0, "name"]],
    ["a formula column with an unsafe name", { ...LINE_DOC, compute: [{ name: "__proto__", program: {} }] }, ["compute", 0, "name"]],
    ["two formula columns with one name", { ...LINE_DOC, compute: [...LINE_DOC.compute!, { name: "cost per run", program: {} }] }, ["compute", 1, "name"]],
    ["a program that is not a record", { ...LINE_DOC, compute: [{ name: "x", program: "cost / runs" }] }, ["compute", 0, "program"]],
    ["a program with a value that JSON cannot hold", { ...LINE_DOC, compute: [{ name: "x", program: { args: [1, Number.NaN] } }] }, ["compute", 0, "program", "args", 1]],
    ["a view that is not a record", { ...LINE_DOC, view: "line" }, ["view"]],
    ["a blank viewer", { ...LINE_DOC, view: { viewer: "" } }, ["view", "viewer"]],
    ["options that are not a record", { ...LINE_DOC, view: { viewer: "chart.line", options: [1] } }, ["view", "options"]],
    ["options with a function", { ...LINE_DOC, view: { viewer: "chart.line", options: { format: () => "" } } }, ["view", "options", "format"]],
    ["a limit list that is not an array", { ...LINE_DOC, limits: 100 }, ["limits"]],
    ["a limit with a value that is not finite", { ...LINE_DOC, limits: [{ value: Number.POSITIVE_INFINITY, label: "Top" }] }, ["limits", 0, "value"]],
    ["a limit with no label", { ...LINE_DOC, limits: [{ value: 3 }] }, ["limits", 0, "label"]],
    ["a limit with a field that a limit does not have", { ...LINE_DOC, limits: [{ value: 3, label: "Top", color: "red" }] }, ["limits", 0, "color"]],
  ])("refuses %s, with the path of the field", (_name, doc, path) => {
    expect(pathOf(checkChart(doc))).toEqual(path);
  });

  it.each<[string, unknown, Path]>([
    ["a viewer that is not in the catalog", { ...LINE_DOC, view: { viewer: "chart.pie" } }, ["view", "viewer"]],
    ["a viewer that does not accept the shape", { ...LINE_DOC, view: { viewer: "chart.bars" } }, ["view", "viewer"]],
    ["options that the JSON Schema refuses", { ...LINE_DOC, view: { viewer: "chart.line", options: { slots: 9 } } }, ["view", "options", "slots"]],
    ["no options for a viewer with a required prop", { ...LINE_DOC, view: { viewer: "chart.strict" } }, ["view", "options", "title"]],
  ])("with a catalog, refuses %s", (_name, doc, path) => {
    expect(checkChart(doc).tag).toBe("ok");
    expect(pathOf(checkChart(doc, { catalog: CATALOG }))).toEqual(path);
  });
});

describe("proposeCharts", () => {
  const fields: SourceField[] = [
    { name: "day", kind: "time" },
    { name: "cost", kind: "number" },
    { name: "team", kind: "text", role: "dimension" },
  ];

  it("gives a chart for each binding and each chart viewer of its shape, the best binding first", () => {
    const charts = proposeCharts(COSTS, fields, CATALOG);
    expect(charts.map((c) => [c.bind.shape, c.view.viewer, c.title])).toEqual([
      ["time-series", "chart.line", "cost by day and team"],
      ["categories", "chart.bars", "cost by team"],
    ]);
    expect(charts[0]!.bind).toEqual({ source: COSTS, shape: "time-series", map: { points: { fields: { time: "day", value: "cost", series: "team" } } } });
    for (const chart of charts) expect(checkChart(chart, { catalog: CATALOG }).tag).toBe("ok");
  });

  it("does not propose a viewer whose props need a value, or a view that is not a chart", () => {
    const viewers = proposeCharts(COSTS, fields, CATALOG).map((c) => c.view.viewer);
    expect(viewers).not.toContain("chart.strict");
    expect(viewers).not.toContain("table");
  });

  it("names a nested field by the last step of its path in the title", () => {
    const nested: SourceField[] = [{ name: "day", kind: "time" }, { name: "cost in dollars", kind: "number", path: "/cost/usd" }];
    const [chart] = proposeCharts(COSTS, nested, CATALOG);
    expect(chart!.title).toBe("usd by day");
    expect(chart!.bind.map).toEqual({ points: { fields: { time: "day" }, paths: { value: "/cost/usd" } } });
    expect(checkChart(chart, { catalog: CATALOG }).tag).toBe("ok");
  });

  it("gives no chart with no fitting viewer", () => {
    expect(proposeCharts(COSTS, fields, [TABLE])).toEqual([]);
  });
});

describe("the older chart choices", () => {
  it("changes a choice of bars into a chart document and back", () => {
    const choice: ChartChoice = { kind: "bars", shape: "categories", x: "team", y: "cost" };
    const doc = docOf(chartOfChoice(choice, COSTS));
    expect(doc).toEqual({
      format: "chart/1",
      title: "cost by team",
      bind: { source: COSTS, shape: "categories", map: { items: { fields: { name: "team", value: "cost" } } } },
      view: { viewer: CHOICE_VIEWERS.bars },
    });
    expect(docOf(choiceOfChart(doc))).toEqual(choice);
  });

  it("changes a choice of a line with its series, with a title and viewers of the host", () => {
    const choice: ChartChoice = { kind: "line", shape: "time-series", x: "day", y: "cost", series: "team" };
    const viewers = { bars: "kit.bars", line: "kit.line" };
    const doc = docOf(chartOfChoice(choice, COSTS, { title: "Cost", viewers }));
    expect(doc.title).toBe("Cost");
    expect(doc.view.viewer).toBe("kit.line");
    expect(doc.bind.map).toEqual({ points: { fields: { time: "day", value: "cost", series: "team" } } });
    expect(docOf(choiceOfChart(doc, { viewers }))).toEqual(choice);
  });

  it.each<[string, unknown, Path]>([
    ["a value that is not a record", "bars", []],
    ["another kind", { kind: "pie", shape: "categories", x: "a", y: "b" }, ["kind"]],
    ["a shape of the other kind", { kind: "bars", shape: "time-series", x: "a", y: "b" }, ["shape"]],
    ["a series of bars", { kind: "bars", shape: "categories", x: "a", y: "b", series: "c" }, ["series"]],
    ["a blank column", { kind: "line", shape: "time-series", x: "a", y: "" }, ["y"]],
    ["a series that is not a text", { kind: "line", shape: "time-series", x: "a", y: "b", series: 3 }, ["series"]],
  ])("refuses a choice with %s", (_name, choice, path) => {
    expect(pathOf(checkChoice(choice))).toEqual(path);
    expect(pathOf(chartOfChoice(choice, COSTS))).toEqual(path);
  });

  it("refuses a bad source with the path in the document", () => {
    expect(pathOf(chartOfChoice({ kind: "bars", shape: "categories", x: "a", y: "b" }, { kind: "", name: "costs" }))).toEqual(["bind", "source", "kind"]);
  });

  it.each<[string, ChartDoc, Path]>([
    ["options", LINE_DOC, ["view", "options"]],
    ["a formula column", { ...LINE_DOC, view: { viewer: "chart.line" } }, ["compute"]],
    ["a limit", { ...LINE_DOC, compute: [], view: { viewer: "chart.line" } }, ["limits"]],
    ["another shape", { ...LINE_DOC, bind: { source: COSTS, shape: "distribution", map: { values: { fields: { value: "cost" } } } } }, ["bind", "shape"]],
    ["another viewer", { ...LINE_DOC, view: { viewer: "chart.area" } }, ["view", "viewer"]],
    [
      "a path of a nested field",
      { format: "chart/1", title: "Cost", bind: { source: COSTS, shape: "categories", map: { items: { fields: { name: "team" }, paths: { value: "/cost/usd" } } } }, view: { viewer: "chart.bars" } },
      ["bind", "map", "items", "paths"],
    ],
  ])("gives no choice for a document with %s", (_name, doc, path) => {
    expect(pathOf(choiceOfChart(doc))).toEqual(path);
  });
});

// ---- Property tests --------------------------------------------------------------------------------------------

const name = fc.stringMatching(/^[a-z][a-z ]{0,8}$/);
const nonBlank = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim() !== "");
const jsonRecord = fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/), fc.jsonValue({ maxDepth: 2 }), { maxKeys: 4 });

/** A binding of one of three shapes, with a source field for each field of the shape. */
const bindArb = fc.record({ kind: name, sourceName: name, x: name, y: name, series: fc.option(name, { nil: undefined }), shape: fc.constantFrom("time-series", "categories", "distribution") }).map(({ kind, sourceName, x, y, series, shape }) => ({
  source: { kind, name: sourceName },
  shape,
  map:
    shape === "time-series"
      ? { points: { fields: { time: x, value: y, ...(series === undefined ? {} : { series }) } } }
      : shape === "categories"
        ? { items: { fields: { name: x, value: y } } }
        : { values: { fields: { value: y } } },
}));

/** A valid chart document. */
const docArb: fc.Arbitrary<ChartDoc> = fc
  .record(
    {
      title: nonBlank,
      bind: bindArb,
      compute: fc.uniqueArray(fc.record({ name, program: jsonRecord }), { selector: (c) => c.name, maxLength: 3 }),
      view: fc.record({ viewer: nonBlank, options: jsonRecord }, { requiredKeys: ["viewer"] }),
      limits: fc.array(fc.record({ value: fc.double({ noNaN: true, noDefaultInfinity: true }), label: nonBlank }), { maxLength: 3 }),
    },
    { requiredKeys: ["title", "bind", "view"] },
  )
  .map((parts) => ({ format: CHART_FORMAT, ...parts }) as ChartDoc);

/** A plant: one bad field of a valid document, and the path that `checkChart` gives. */
type Plant = (doc: ChartDoc) => [unknown, Path];
const PLANTS: readonly [string, Plant][] = [
  ["format", (doc) => [{ ...doc, format: "chart/0" }, ["format"]]],
  ["title", (doc) => [{ ...doc, title: "" }, ["title"]]],
  ["other field", (doc) => [{ ...doc, kind: "line" }, ["kind"]]],
  ["shape", (doc) => [{ ...doc, bind: { ...doc.bind, shape: "pie" } }, ["bind", "shape"]]],
  ["source", (doc) => [{ ...doc, bind: { ...doc.bind, source: { kind: doc.bind.source.kind, name: " " } } }, ["bind", "source", "name"]]],
  ["column name", (doc) => [{ ...doc, compute: [...(doc.compute ?? []), { name: "", program: {} }] }, ["compute", (doc.compute ?? []).length, "name"]]],
  ["same column name", (doc) => [{ ...doc, compute: [...(doc.compute ?? []), { name: "A", program: {} }, { name: "A", program: {} }] }, ["compute", (doc.compute ?? []).length + 1, "name"]]],
  ["program", (doc) => [{ ...doc, compute: [...(doc.compute ?? []), { name: "é", program: { at: [Number.NaN] } }] }, ["compute", (doc.compute ?? []).length, "program", "at", 0]]],
  ["viewer", (doc) => [{ ...doc, view: { ...doc.view, viewer: 7 } }, ["view", "viewer"]]],
  ["options", (doc) => [{ ...doc, view: { ...doc.view, options: { ...doc.view.options, zz: Number.NEGATIVE_INFINITY } } }, ["view", "options", "zz"]]],
  ["limit value", (doc) => [{ ...doc, limits: [...(doc.limits ?? []), { value: "100", label: "Top" }] }, ["limits", (doc.limits ?? []).length, "value"]]],
  ["limit label", (doc) => [{ ...doc, limits: [...(doc.limits ?? []), { value: 1, label: "" }] }, ["limits", (doc.limits ?? []).length, "label"]]],
];

/** An older chart choice. */
const choiceArb: fc.Arbitrary<ChartChoice> = fc.oneof(
  fc.record({ kind: fc.constant("bars" as const), shape: fc.constant("categories" as const), x: nonBlank, y: nonBlank }),
  fc.record({ kind: fc.constant("line" as const), shape: fc.constant("time-series" as const), x: nonBlank, y: nonBlank, series: nonBlank }, { requiredKeys: ["kind", "shape", "x", "y"] }),
);

describe("the properties of the chart documents", () => {
  it("each valid document passes checkChart, and the result is the document", async () => {
    await fc.assert(
      fc.property(docArb, (doc) => {
        const checked = checkChart(doc);
        return checked.tag === "ok" && checked.value === doc;
      }),
      params("valid documents pass"),
    );
  });

  it("a planted bad field gives its path", async () => {
    await fc.assert(
      fc.property(docArb, fc.constantFrom(...PLANTS), (doc, [, plant]) => {
        const [bad, path] = plant(doc);
        expect(pathOf(checkChart(bad))).toEqual(path);
      }),
      params("a planted field gives its path"),
    );
  });

  it("checkChart gives a result for each value, and never throws", async () => {
    await fc.assert(
      fc.property(fc.anything(), (value) => ["ok", "err"].includes(checkChart(value, { catalog: CATALOG }).tag)),
      params("no throw"),
    );
  });

  it("each older choice gives a valid document with no loss", async () => {
    await fc.assert(
      fc.property(choiceArb, fc.record({ kind: nonBlank, name: nonBlank }), (choice, source) => {
        const doc = docOf(chartOfChoice(choice, source));
        expect(checkChart(doc).tag).toBe("ok");
        expect(doc.bind.source).toEqual(source);
        expect(docOf(choiceOfChart(doc))).toEqual(choice);
      }),
      params("older choices"),
    );
  });

  it("each proposed chart passes checkChart with the same catalog", async () => {
    const kinds: FieldKind[] = ["number", "text", "key", "time", "point"];
    const roles: FieldRole[] = ["measure", "dimension", "time", "id", "label"];
    const fieldsArb: fc.Arbitrary<SourceField[]> = fc.uniqueArray(
      fc.record({ name: fc.constantFrom("day", "cost", "team", "value", "name", "a", "b"), kind: fc.constantFrom(...kinds), role: fc.constantFrom(...roles), optional: fc.boolean() }, { requiredKeys: ["name", "kind", "optional"] }),
      { selector: (f) => f.name, maxLength: 6 },
    );
    await fc.assert(
      fc.property(fieldsArb, (fields) => {
        for (const chart of proposeCharts(COSTS, fields, CATALOG)) expect(docOf(checkChart(chart, { catalog: CATALOG }))).toBe(chart);
      }),
      params("proposed charts pass"),
    );
  });
});
