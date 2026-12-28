import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { err, ok, type Result } from "@mark1russell7/optional";
import type { Path } from "@mark1russell7/optional/read";
import { createRegistry, dispatch } from "../index.js";
import { SHAPES, checkShape, shapeById, shapeType, shaped, viewersOf, type FieldKind, type FieldRole, type Shape, type ShapeData, type ViewerDeclaration } from "../shapes.js";
import {
  bindErrorText,
  bindLive,
  bindOnce,
  bindRows,
  checkBinding,
  proposeBindings,
  resolveArgs,
  type BindError,
  type Binding,
  type Bound,
  type SourceAdapter,
  type SourceField,
  type SourceList,
  type SourceRequest,
  type StepRunner,
} from "../bind.js";

/** The rows of the fixture source: the cost of each team on each day. */
const COSTS = [
  { day: "2026-12-01", cost: 12.5, team: "build", note: "first" },
  { day: "2026-12-02", cost: 14, team: "build" },
  { day: "2026-12-02", cost: 3, team: "docs" },
  { day: "2026-12-03", cost: 4, team: "docs" },
];

const SERIES: Binding = { source: { kind: "query", name: "costs" }, shape: "time-series", map: { points: { fields: { time: "day", value: "cost", series: "team" } } } };

const boundOf = (result: Result<Bound, BindError>): Bound => {
  if (result.tag === "err") throw new Error(bindErrorText(result.error));
  return result.value;
};
const errorOf = (result: Result<Bound, BindError>): BindError => {
  if (result.tag === "ok") throw new Error("expected an error");
  return result.error;
};

/**
 * A step runner of the tests. The program `{ keep, is }` keeps the rows whose field `keep` is `is`. The program
 * `{ keep, isState }` compares with a field of the state. The program `{ fail }` gives an error.
 */
const runStep: StepRunner = (step, rows, context) => {
  const { keep, is, isState, fail, bad } = step.program as { keep?: string; is?: unknown; isState?: string; fail?: string; bad?: boolean };
  if (fail !== undefined) return err(fail);
  if (bad) return ok("no rows" as unknown as readonly unknown[]);
  const wanted = isState === undefined ? is : context.state[isState];
  return ok(rows.filter((row) => (row as Record<string, unknown>)[keep!] === wanted));
};

describe("bindRows: a fit", () => {
  it("maps each source field to its field of the shape, and checks the data", () => {
    const bound = boundOf(bindRows(SERIES, COSTS));
    expect(bound.shape.id).toBe("time-series");
    expect(bound.cuts).toEqual([]);
    expect(bound.data).toEqual({
      points: [
        { time: Date.UTC(2026, 11, 1), value: 12.5, series: "build" },
        { time: Date.UTC(2026, 11, 2), value: 14, series: "build" },
        { time: Date.UTC(2026, 11, 2), value: 3, series: "docs" },
        { time: Date.UTC(2026, 11, 3), value: 4, series: "docs" },
      ],
    });
  });

  it("gives the same data as the check of the shape", () => {
    const renamed = COSTS.map((row) => ({ time: row.day, value: row.cost, series: row.team }));
    expect(checkShape(shapeById("time-series")!, { points: renamed })).toEqual({ tag: "ok", value: boundOf(bindRows(SERIES, COSTS)).data });
  });

  it("finds the rows at the key `from` of the output", () => {
    const binding: Binding = { ...SERIES, map: { points: { from: "items", fields: { time: "day", value: "cost" } } } };
    expect(boundOf(bindRows(binding, { items: COSTS.slice(0, 1), total: 4 })).data).toEqual({ points: [{ time: Date.UTC(2026, 11, 1), value: 12.5 }] });
  });

  it("reads a record as one row", () => {
    const binding: Binding = { source: { kind: "collection", name: "notes" }, shape: "text", map: { text: { fields: { text: "body" } } } };
    expect(boundOf(bindRows(binding, { id: "n1", body: "A plain text." })).data).toEqual({ text: [{ text: "A plain text." }] });
  });

  it("maps two parts, and leaves out an optional part with no rows", () => {
    const binding: Binding = {
      source: { kind: "procedure", name: "choices" },
      shape: "options",
      map: {
        options: { from: "choices", fields: { id: "key", title: "name" } },
        measures: { from: "numbers", fields: { option: "choice", name: "measure", value: "amount" } },
        recommended: { from: "pick", fields: { option: "choice" } },
      },
    };
    const output = { choices: [{ key: "a", name: "Buy" }, { key: "b", name: "Rent" }], pick: { choice: "b" } };
    expect(boundOf(bindRows(binding, output)).data).toEqual({ options: [{ id: "a", title: "Buy" }, { id: "b", title: "Rent" }], recommended: [{ option: "b" }] });
    expect(boundOf(bindRows(binding, { ...output, numbers: [{ choice: "a", measure: "cost", amount: 3 }], pick: null })).data["measures"]).toEqual([{ option: "a", name: "cost", value: 3 }]);
  });

  it("keeps each row of a table with an empty map, and gives the named columns with a map", () => {
    const table = (fields: Record<string, string>): Binding => ({ source: { kind: "query", name: "costs" }, shape: "table", map: { rows: { fields } } });
    expect(boundOf(bindRows(table({}), COSTS)).data).toEqual({ rows: COSTS });
    expect(boundOf(bindRows(table({ Team: "team", Cost: "cost" }), COSTS.slice(2, 3))).data).toEqual({ rows: [{ Team: "docs", Cost: 3 }] });
  });

  it("refuses the field name __proto__ in the map of a table, and reads a source field of that name", () => {
    const binding: Binding = { source: { kind: "query", name: "costs" }, shape: "table", map: { rows: { fields: { ["__proto__"]: "team" } } } };
    const error = errorOf(bindRows(binding, COSTS.slice(0, 1)));
    expect(error).toEqual({ stage: "binding", path: ["map", "rows", "fields", "__proto__"], expected: "field name other than __proto__, constructor and prototype", found: "string" });
    expect(bindErrorText(error)).toBe("binding $.map.rows.fields.__proto__: expected field name other than __proto__, constructor and prototype, found string");
    // The name of a source field is data of the source. The row of the shape gets its value under a safe name.
    const renamed: Binding = { ...binding, map: { rows: { fields: { Team: "__proto__" } } } };
    const row = boundOf(bindRows(renamed, [JSON.parse('{ "__proto__": "build" }')])).data["rows"]![0]!;
    expect(row).toEqual({ Team: "build" });
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  });
});

describe("bindRows: a mismatch", () => {
  it("names the path in the shape and the source field of the bad value", () => {
    const rows = [...COSTS.slice(0, 3), { day: "2026-12-03", cost: "4", team: "docs" }];
    const error = errorOf(bindRows(SERIES, rows));
    expect(error).toEqual({ stage: "shape", path: ["points", 3, "value"], expected: "number", found: "string", sourceField: "cost" });
    expect(bindErrorText(error)).toBe('$.points[3].value (source field "cost"): expected number, found string');
  });

  it("names the source field that a row does not have", () => {
    const error = errorOf(bindRows(SERIES, [{ cost: 1, team: "a" }]));
    expect(bindErrorText(error)).toBe('$.points[0].time (source field "day"): expected ISO 8601 time or number of milliseconds, found undefined');
  });

  it("names the part when the count of rows is wrong", () => {
    const binding: Binding = { source: { kind: "query", name: "costs" }, shape: "text", map: { text: { fields: { text: "team" } } } };
    const error = errorOf(bindRows(binding, COSTS));
    expect(error).toMatchObject({ stage: "shape", path: ["text"] });
    expect(error.sourceField).toBeUndefined();
    expect(bindErrorText(error)).toBe("$.text: expected array of 1 row (it has 4), found array");
  });

  it("refuses an output with no rows, and a row that is not a record", () => {
    const from: Binding = { ...SERIES, map: { points: { from: "items", fields: { time: "day", value: "cost" } } } };
    expect(errorOf(bindRows(SERIES, "rows"))).toEqual({ stage: "source", path: [], expected: "array of rows or record", found: "string" });
    expect(bindErrorText(errorOf(bindRows(from, { rows: COSTS })))).toBe("source output $.items: expected array of rows or record, found undefined");
    expect(errorOf(bindRows(from, { items: [COSTS[0], 7] }))).toEqual({ stage: "source", path: ["items", 1], expected: "record", found: "number" });
    expect(errorOf(bindRows(SERIES, [null])).path).toEqual([0]);
  });

  it("gives the error of the binding, and does not throw for a bad binding", () => {
    const error = errorOf(bindRows({ ...SERIES, shape: "pie" }, COSTS));
    expect(error).toMatchObject({ stage: "binding", path: ["shape"] });
    expect(bindErrorText(error)).toMatch(/^binding \$\.shape: expected id of a shape: time-series, /);
    expect(errorOf(bindRows(null as unknown as Binding, COSTS))).toEqual({ stage: "binding", path: [], expected: "record", found: "null" });
  });

  it("uses the shapes of the options", () => {
    const pairs: Shape = { id: "pairs", title: "Pairs", description: "Two values.", parts: [{ name: "rows", description: "A row.", fields: [{ name: "a", kind: "number", role: "measure", description: "A." }] }] };
    const binding: Binding = { source: { kind: "query", name: "costs" }, shape: "pairs", map: { rows: { fields: { a: "cost" } } } };
    expect(errorOf(bindRows(binding, COSTS)).path).toEqual(["shape"]);
    expect(boundOf(bindRows(binding, COSTS.slice(0, 1), { shapes: [pairs] })).data).toEqual({ rows: [{ a: 12.5 }] });
  });
});

describe("bindRows: a path to a nested field", () => {
  const RUNS = [
    { day: "2026-12-01", cost: { usd: 2, by: [{ team: "build" }] }, "a/b": 7 },
    { day: "2026-12-02", cost: { usd: 3, by: [{ team: "docs" }] }, "a/b": 8 },
  ];
  const nested = (paths: Readonly<Record<string, string>>, fields: Readonly<Record<string, string>> = { time: "day" }): Binding => ({
    source: { kind: "query", name: "runs" },
    shape: "time-series",
    map: { points: { fields, paths } },
  });

  it("reads a field of a record in the row, and an item of a list", () => {
    expect(boundOf(bindRows(nested({ value: "/cost/usd", series: "/cost/by/0/team" }), RUNS)).data).toEqual({
      points: [
        { time: Date.parse("2026-12-01"), value: 2, series: "build" },
        { time: Date.parse("2026-12-02"), value: 3, series: "docs" },
      ],
    });
  });

  it("reads a key with a slash, and a map whose fields are all paths", () => {
    expect(boundOf(bindRows(nested({ time: "/day", value: "/a~1b" }, {}), RUNS)).data).toEqual({
      points: [
        { time: Date.parse("2026-12-01"), value: 7 },
        { time: Date.parse("2026-12-02"), value: 8 },
      ],
    });
  });

  it("reads a name that starts with a slash as one key of the row, as before", () => {
    const binding: Binding = { source: { kind: "query", name: "runs" }, shape: "categories", map: { items: { fields: { name: "day", value: "/cost/usd" } } } };
    expect(boundOf(bindRows(binding, [{ day: "Mon", "/cost/usd": 5, cost: { usd: 2 } }])).data).toEqual({ items: [{ name: "Mon", value: 5 }] });
  });

  it("names the path of the bad value in the error", () => {
    const error = errorOf(bindRows(nested({ value: "/cost/usd" }), [{ day: "2026-12-01", cost: { usd: "2" } }]));
    expect(error).toMatchObject({ stage: "shape", path: ["points", 0, "value"], sourceField: "/cost/usd" });
    expect(bindErrorText(error)).toBe('$.points[0].value (source field "/cost/usd"): expected number, found string');
  });

  it("gives a row with no value at the path the error of an absent field", () => {
    for (const cost of [undefined, null, 4, "text", {}]) {
      expect(errorOf(bindRows(nested({ value: "/cost/usd" }), [{ day: "2026-12-01", cost }]))).toMatchObject({ stage: "shape", path: ["points", 0, "value"], found: "undefined" });
    }
    // The reader reads own fields only: `constructor` of a prototype is not a value of the row.
    expect(errorOf(bindRows(nested({ value: "/cost/constructor" }), RUNS)).path).toEqual(["points", 0, "value"]);
  });

  it("maps the paths of a table, whose part has no fields", () => {
    const table: Binding = { source: { kind: "query", name: "runs" }, shape: "table", map: { rows: { fields: { day: "day" }, paths: { usd: "/cost/usd" } } } };
    expect(boundOf(bindRows(table, RUNS)).data).toEqual({ rows: [{ day: "2026-12-01", usd: 2 }, { day: "2026-12-02", usd: 3 }] });
  });

  it("refuses a bad path, a field with a name and a path, and a field that the part does not have", () => {
    const at = (binding: unknown): Path => {
      const checked = checkBinding(binding);
      if (checked.tag === "ok") throw new Error("expected an error");
      return checked.error.path;
    };
    for (const pointer of ["cost/usd", "", "/a~2b", 4, null]) expect(at(nested({ value: pointer as string }))).toEqual(["map", "points", "paths", "value"]);
    expect(at(nested({ value: "/cost/usd" }, { time: "day", value: "cost" }))).toEqual(["map", "points", "paths", "value"]);
    expect(at(nested({ value: "/cost/usd", colour: "/a" }))).toEqual(["map", "points", "paths", "colour"]);
    expect(at(nested(JSON.parse('{"value":"/cost/usd","__proto__":"/a"}') as Record<string, string>))).toEqual(["map", "points", "paths", "__proto__"]);
    expect(at({ ...nested({}), map: { points: { fields: { time: "day", value: "a" }, paths: [] } } })).toEqual(["map", "points", "paths"]);
    expect(at(nested({ series: "/cost/by/0/team" }))).toEqual(["map", "points", "fields", "value"]);
  });

  it("reads the same value as the walk of the keys, for each record", async () => {
    const key = fc.string({ minLength: 1, maxLength: 4 }).filter((text) => text !== "__proto__");
    await fc.assert(
      fc.property(fc.array(key, { minLength: 1, maxLength: 4 }), fc.double({ noNaN: true, noDefaultInfinity: true }), (keys, value) => {
        const row = keys.reduceRight<unknown>((inner, name) => ({ [name]: inner }), value);
        const pointer = keys.map((name) => `/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
        const bound = boundOf(bindRows({ source: { kind: "query", name: "one" }, shape: "table", map: { rows: { fields: {}, paths: { value: pointer } } } }, [row]));
        expect(bound.data).toEqual({ rows: [{ value }] });
      }),
      { seed: seedOf("splay bind: a path reads the same value"), numRuns: 200 },
    );
  });
});

describe("bindRows: steps", () => {
  const withSteps = (...steps: NonNullable<Binding["steps"]>): Binding => ({ ...SERIES, steps });

  it("runs a step on the source rows before the map", () => {
    // The field `note` is not in the map: the step reads the source row.
    const bound = boundOf(bindRows(withSteps({ program: { keep: "note", is: "first" }, limit: 10 }), COSTS, { runStep }));
    expect(bound.data["points"]).toEqual([{ time: Date.UTC(2026, 11, 1), value: 12.5, series: "build" }]);
    expect(bound.cuts).toEqual([]);
  });

  it("gives the state to the runner, and runs the steps in their order", () => {
    const binding = withSteps({ program: { keep: "team", isState: "picked" }, limit: 10 }, { program: { keep: "cost", is: 4 }, limit: 10 });
    const bound = boundOf(bindRows(binding, COSTS, { runStep, state: { picked: "docs" } }));
    expect(bound.data["points"]).toEqual([{ time: Date.UTC(2026, 11, 3), value: 4, series: "docs" }]);
    expect(boundOf(bindRows(binding, COSTS, { runStep })).data["points"]).toEqual([]);
  });

  it("cuts the rows of a step to its limit, and records the cut", () => {
    const bound = boundOf(bindRows(withSteps({ program: { keep: "team", is: "build" }, limit: 1 }), COSTS, { runStep }));
    expect(bound.data["points"]).toHaveLength(1);
    expect(bound.cuts).toEqual([{ step: 0, part: "points", limit: 1, total: 2 }]);
  });

  it("runs a step only on the rows of its part", () => {
    const binding: Binding = {
      source: { kind: "procedure", name: "choices" },
      shape: "options",
      map: { options: { from: "choices", fields: { id: "key", title: "name" } }, measures: { from: "numbers", fields: { option: "choice", name: "measure", value: "amount" } } },
      steps: [{ program: { keep: "measure", is: "cost" }, limit: 5, part: "measures" }],
    };
    const output = { choices: [{ key: "a", name: "Buy" }], numbers: [{ choice: "a", measure: "cost", amount: 3 }, { choice: "a", measure: "time", amount: 9 }] };
    const bound = boundOf(bindRows(binding, output, { runStep }));
    expect(bound.data).toEqual({ options: [{ id: "a", title: "Buy" }], measures: [{ option: "a", name: "cost", value: 3 }] });
  });

  it("refuses steps with no runner, and gives the error of the runner", () => {
    const none = errorOf(bindRows(withSteps({ program: {}, limit: 1 }), COSTS));
    expect(bindErrorText(none)).toBe("binding $.steps[0]: expected step runner in the options, found undefined");
    const failed = errorOf(bindRows(withSteps({ program: { keep: "team", is: "docs" }, limit: 9 }, { program: { fail: "no field x" }, limit: 1 }), COSTS, { runStep }));
    expect(failed).toEqual({ stage: "step", path: ["steps", 1], expected: "rows from the step runner", found: "string", cause: "no field x" });
    expect(bindErrorText(failed)).toBe("binding $.steps[1]: expected rows from the step runner, found string: no field x");
    expect(errorOf(bindRows(withSteps({ program: { bad: true }, limit: 1 }), COSTS, { runStep }))).toMatchObject({ stage: "step", path: ["steps", 0], found: "string" });
  });
});

describe("checkBinding", () => {
  const good = { source: { kind: "query", name: "costs", args: { id: { $state: "picked" }, list: [1, "a", null, true, { deep: { $event: "id" } }] } }, shape: "time-series", map: { points: { from: "rows", fields: { time: "day", value: "cost" } } }, steps: [{ program: { tag: "lit" }, limit: 100, budgetMs: 50 }] };
  const options = { source: { kind: "q", name: "n" }, shape: "options", map: { options: { fields: { id: "a", title: "b" } }, recommended: { fields: { option: "c" } } } };
  const withSource = (source: unknown) => ({ ...good, source });
  const withArgs = (args: unknown) => withSource({ kind: "query", name: "costs", args });
  const withPoints = (points: unknown) => ({ ...good, map: { points } });
  const withStep = (step: unknown) => ({ ...good, steps: [step] });

  it("gives a good binding as it is", () => {
    expect(checkBinding(good)).toEqual({ tag: "ok", value: good });
    expect(checkBinding(SERIES)).toEqual({ tag: "ok", value: SERIES });
    expect(checkBinding(options).tag).toBe("ok");
    expect(checkBinding({ ...options, steps: [{ program: {}, limit: 1, part: "options" }] }).tag).toBe("ok");
    expect(checkBinding({ source: { kind: "q", name: "n" }, shape: "table", map: { rows: { fields: { "Any name": "a" } } } }).tag).toBe("ok");
  });

  it("names the bad field of a bad binding", () => {
    const cases: [unknown, readonly (string | number)[]][] = [
      [[], []],
      [{ ...good, viewer: "line" }, ["viewer"]],
      [withSource("costs"), ["source"]],
      [withSource({ kind: "query", name: "costs", id: 1 }), ["source", "id"]],
      [withSource({ kind: " ", name: "costs" }), ["source", "kind"]],
      [withSource({ kind: "query" }), ["source", "name"]],
      [withArgs([]), ["source", "args"]],
      [withArgs({ $state: "picked" }), ["source", "args", "$state"]],
      [withArgs({ id: { $state: "" } }), ["source", "args", "id"]],
      [withArgs({ id: { $now: "x" } }), ["source", "args", "id"]],
      [withArgs({ id: { $state: "a", more: 1 } }), ["source", "args", "id"]],
      [withArgs({ n: Number.NaN }), ["source", "args", "n"]],
      [withArgs({ at: new Date(0) }), ["source", "args", "at"]],
      [withArgs({ list: [1, [undefined]] }), ["source", "args", "list", 1, 0]],
      [withArgs({ deep: { fn: () => 1 } }), ["source", "args", "deep", "fn"]],
      [{ ...good, shape: "pie" }, ["shape"]],
      [{ ...good, shape: 7 }, ["shape"]],
      [{ ...good, map: [] }, ["map"]],
      [{ ...good, map: { ...good.map, lines: { fields: {} } } }, ["map", "lines"]],
      [{ ...good, map: {} }, ["map", "points"]],
      [withPoints("rows"), ["map", "points"]],
      [withPoints({ fields: { time: "day", value: "cost" }, path: "rows" }), ["map", "points", "path"]],
      [withPoints({ from: "", fields: { time: "day", value: "cost" } }), ["map", "points", "from"]],
      [withPoints({ from: "rows" }), ["map", "points", "fields"]],
      [withPoints({ fields: { time: "day", value: "cost", color: "team" } }), ["map", "points", "fields", "color"]],
      [withPoints({ fields: { time: "day", value: 3 } }), ["map", "points", "fields", "value"]],
      [withPoints({ fields: { time: "day" } }), ["map", "points", "fields", "value"]],
      [{ ...good, steps: {} }, ["steps"]],
      [withStep("filter"), ["steps", 0]],
      [withStep({ program: {}, limit: 1, where: "x" }), ["steps", 0, "where"]],
      [withStep({ program: "team = docs", limit: 1 }), ["steps", 0, "program"]],
      [withStep({ program: {} }), ["steps", 0, "limit"]],
      [withStep({ program: {}, limit: 0 }), ["steps", 0, "limit"]],
      [withStep({ program: {}, limit: 1.5 }), ["steps", 0, "limit"]],
      [withStep({ program: {}, limit: 1, budgetMs: 0 }), ["steps", 0, "budgetMs"]],
      [withStep({ program: {}, limit: 1, part: "edges" }), ["steps", 0, "part"]],
      [{ ...options, steps: [{ program: {}, limit: 1 }] }, ["steps", 0, "part"]],
    ];
    for (const [input, path] of cases) {
      const result = checkBinding(input);
      expect(result.tag === "err" ? result.error.path : "ok", JSON.stringify(input)).toEqual(path);
    }
  });

  it("names the choices in the expected value", () => {
    const expected = (input: unknown): string => {
      const result = checkBinding(input);
      return result.tag === "err" ? result.error.expected : "ok";
    };
    expect(expected({ ...good, viewer: "line" })).toBe("one of the fields source, shape, map, steps");
    expect(expected(withArgs({ id: { $now: "x" } }))).toBe("reference { $state: name } or { $event: name }");
    expect(expected({ ...good, map: { ...good.map, lines: { fields: {} } } })).toBe("part of the shape time-series: points");
    expect(expected(withPoints({ fields: { time: "day", value: "cost", color: "team" } }))).toBe("field of the part points: time, value, series");
    expect(expected({ ...options, steps: [{ program: {}, limit: 1 }] })).toBe("mapped part: options, recommended");
  });

  it("uses the shapes of the second argument", () => {
    expect(checkBinding(good, []).tag).toBe("err");
    expect(checkBinding(good, [shapeById("time-series")!]).tag).toBe("ok");
  });

  it("does not throw for any value", async () => {
    await fc.assert(fc.property(fc.anything(), fc.anything(), (binding, output) => ["ok", "err"].includes(checkBinding(binding).tag) && ["ok", "err"].includes(bindRows(binding as Binding, output).tag)));
  });
});

describe("resolveArgs", () => {
  it("keeps each literal, and gives the value of each reference", () => {
    const args = { id: { $state: "picked" }, from: { $event: "id" }, limit: 10, tags: ["a", { $state: "tag" }], more: { deep: [{ $event: "n" }], off: false, none: null } };
    const result = resolveArgs(args, { state: { picked: "item-7", tag: "b" }, event: { id: 3, n: { x: 1 } } });
    expect(result).toEqual({ tag: "ok", value: { id: "item-7", from: 3, limit: 10, tags: ["a", "b"], more: { deep: [{ x: 1 }], off: false, none: null } } });
  });

  it("gives an empty record for no arguments", () => {
    expect(resolveArgs(undefined)).toEqual({ tag: "ok", value: {} });
    expect(resolveArgs({ a: 1 })).toEqual({ tag: "ok", value: { a: 1 } });
  });

  it("names the path of a reference to an absent field", () => {
    expect(resolveArgs({ id: { $state: "picked" } }, { state: { other: 1 } })).toEqual({ tag: "err", error: { path: ["id"], expected: 'state field "picked"', found: "undefined" } });
    expect(resolveArgs({ filter: { ids: [1, { $event: "id" }] } })).toEqual({ tag: "err", error: { path: ["filter", "ids", 1], expected: 'event field "id"', found: "undefined" } });
  });

  it("does not read a field of the prototype of the state", () => {
    expect(resolveArgs({ id: { $state: "constructor" } }, { state: {} }).tag).toBe("err");
  });
});

/** An adapter of the tests: a collection of records, read as a list or as one record by its id. */
const collection = (rows: readonly { readonly id: string }[], seen: SourceRequest[] = []): SourceAdapter => ({
  read(request) {
    seen.push(request);
    const id = request.args["id"];
    return id === undefined ? rows : rows.find((row) => row.id === id);
  },
});

describe("bindOnce", () => {
  const ITEMS = [
    { id: "a", title: "Runner", cost: 120, unit: "USD" },
    { id: "b", title: "Disk", cost: 80, unit: "USD" },
  ];
  const figures = (args?: Binding["source"]["args"]): Binding => ({
    source: { kind: "collection", name: "items", ...(args === undefined ? {} : { args }) },
    shape: "figures",
    map: { figures: { fields: { label: "title", value: "cost", unit: "unit" } } },
  });

  it("reads the rows of the source through the adapter of its kind", async () => {
    const seen: SourceRequest[] = [];
    const bound = boundOf(await bindOnce(figures(), { collection: collection(ITEMS, seen) }));
    expect(bound.data["figures"]).toEqual([{ label: "Runner", value: 120, unit: "USD" }, { label: "Disk", value: 80, unit: "USD" }]);
    expect(seen).toEqual([{ kind: "collection", name: "items", args: {} }]);
  });

  it("reads one record by the id of the state", async () => {
    const seen: SourceRequest[] = [];
    const bound = boundOf(await bindOnce(figures({ id: { $state: "picked" } }), { collection: collection(ITEMS, seen) }, { state: { picked: "b" } }));
    expect(bound.data).toEqual({ figures: [{ label: "Disk", value: 80, unit: "USD" }] });
    expect(seen).toEqual([{ kind: "collection", name: "items", args: { id: "b" } }]);
  });

  it("reads one record by the id of an event, from a promise", async () => {
    const later: SourceAdapter = { read: async (request) => ITEMS.find((row) => row.id === request.args["id"]) };
    const bound = boundOf(await bindOnce(figures({ id: { $event: "id" } }), { collection: later }, { event: { id: "a" } }));
    expect(bound.data["figures"]).toEqual([{ label: "Runner", value: 120, unit: "USD" }]);
  });

  it("names the argument whose reference has no value, and does not read", async () => {
    const seen: SourceRequest[] = [];
    const error = errorOf(await bindOnce(figures({ id: { $state: "picked" } }), { collection: collection(ITEMS, seen) }));
    expect(error).toEqual({ stage: "args", path: ["source", "args", "id"], expected: 'state field "picked"', found: "undefined" });
    expect(bindErrorText(error)).toBe('binding $.source.args.id: expected state field "picked", found undefined');
    expect(seen).toEqual([]);
  });

  it("refuses a kind with no adapter, a bad binding and a record that the source does not have", async () => {
    const adapters = { collection: collection(ITEMS), query: collection([]) };
    const none = errorOf(await bindOnce({ ...figures(), source: { kind: "topic", name: "items" } }, adapters));
    expect(none).toEqual({ stage: "binding", path: ["source", "kind"], expected: "kind with an adapter: collection, query", found: "string" });
    expect(errorOf(await bindOnce({ ...figures(), shape: "pie" }, adapters)).stage).toBe("binding");
    expect(errorOf(await bindOnce(figures({ id: "zz" }), adapters))).toMatchObject({ stage: "source", path: [], found: "undefined" });
    // The name of a field of the prototype is not the kind of an adapter.
    expect(errorOf(await bindOnce({ ...figures(), source: { kind: "toString", name: "items" } }, adapters)).path).toEqual(["source", "kind"]);
  });

  it("gives the thrown value of a failed read", async () => {
    const down = new Error("offline");
    const thrown = errorOf(await bindOnce(figures(), { collection: { read: () => { throw down; } } }));
    expect(thrown).toEqual({ stage: "source", path: [], expected: "output of the source", found: "object", cause: down });
    const rejected = errorOf(await bindOnce(figures(), { collection: { read: () => Promise.reject("no route") } }));
    expect(bindErrorText(rejected)).toBe("source output $: expected output of the source, found string: no route");
  });
});

describe("bindLive", () => {
  /** A source of the tests that a test drives: it keeps the functions of the last subscribe. */
  const liveSource = () => {
    const state = { emit: (_output: unknown): void => {}, fail: (_cause: unknown): void => {}, stops: 0, requests: [] as SourceRequest[] };
    const adapter: SourceAdapter = {
      read: () => [],
      subscribe(request, emit, fail) {
        state.requests.push(request);
        state.emit = emit;
        state.fail = fail;
        return () => {
          state.stops++;
        };
      },
    };
    return { state, adapter };
  };

  it("gives the data of the shape for each output of the source, until the stop", () => {
    const { state, adapter } = liveSource();
    const results: Result<Bound, BindError>[] = [];
    const stop = bindLive({ ...SERIES, source: { kind: "topic", name: "costs", args: { team: { $state: "team" } } } }, { topic: adapter }, { state: { team: "docs" } }, (result) => results.push(result));
    expect(results).toEqual([]);
    expect(state.requests).toEqual([{ kind: "topic", name: "costs", args: { team: "docs" } }]);

    state.emit(COSTS.slice(0, 1));
    state.emit(COSTS.slice(0, 2));
    expect(results.map((result) => boundOf(result).data["points"]!.length)).toEqual([1, 2]);
    expect(boundOf(results[1]!).data["points"]![1]).toEqual({ time: Date.UTC(2026, 11, 2), value: 14, series: "build" });

    state.emit([{ day: "2026-12-04", cost: "x" }]);
    expect(bindErrorText(errorOf(results[2]!))).toBe('$.points[0].value (source field "cost"): expected number, found string');
    state.fail("socket closed");
    expect(errorOf(results[3]!)).toMatchObject({ stage: "source", cause: "socket closed" });

    stop();
    state.emit(COSTS);
    state.fail("late");
    expect(results).toHaveLength(4);
    expect(state.stops).toBe(1);
  });

  it("gives one result from one read for an adapter with no subscribe", async () => {
    const results: Result<Bound, BindError>[] = [];
    bindLive(SERIES, { query: { read: () => COSTS } }, {}, (result) => results.push(result));
    await Promise.resolve();
    await Promise.resolve();
    expect(results.map((result) => boundOf(result).data["points"]!.length)).toEqual([4]);

    bindLive(SERIES, { query: { read: () => Promise.reject(new Error("offline")) } }, {}, (result) => results.push(result));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errorOf(results[1]!).stage).toBe("source");
  });

  it("gives no result of a read that ends after the stop", async () => {
    const results: Result<Bound, BindError>[] = [];
    const stop = bindLive(SERIES, { query: { read: async () => COSTS } }, {}, (result) => results.push(result));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results).toEqual([]);
  });

  it("gives one error for a binding that does not open, and for a subscribe that throws", () => {
    const results: Result<Bound, BindError>[] = [];
    const push = (result: Result<Bound, BindError>): void => void results.push(result);
    bindLive(SERIES, {}, {}, push)();
    bindLive({ ...SERIES, source: { kind: "query", name: "costs", args: { id: { $event: "id" } } } }, { query: { read: () => [] } }, {}, push)();
    const broken: SourceAdapter = { read: () => [], subscribe: () => { throw new Error("no socket"); } };
    bindLive(SERIES, { query: broken }, {}, push)();
    const thrown: SourceAdapter = { read: () => { throw new Error("no read"); } };
    bindLive(SERIES, { query: thrown }, {}, push)();
    expect(results.map((result) => errorOf(result).stage)).toEqual(["binding", "args", "source", "source"]);
  });
});

describe("one binding, each viewer of its shape", () => {
  interface TextViewer extends ViewerDeclaration {
    readonly render: (data: ShapeData) => string;
  }
  // No viewer names a source or a binding, and no binding names a viewer.
  const viewers: readonly TextViewer[] = [
    { id: "line", title: "Line", accepts: ["time-series"], render: (data) => `line of ${data["points"]!.length} points` },
    { id: "spark", title: "Spark", accepts: ["time-series", "distribution"], render: (data) => `spark ${data["points"]!.map((row) => row["value"]).join(" ")}` },
    { id: "bars", title: "Bars", accepts: ["categories"], render: (data) => `bars of ${data["items"]!.length}` },
    { id: "table", title: "Table", accepts: ["*"], render: (data) => `table of ${Object.values(data).flat().length} rows` },
  ];

  it("draws the bound data in each viewer that accepts the shape", () => {
    const bound = boundOf(bindRows(SERIES, COSTS));
    const drawn = viewersOf(viewers, bound.shape.id).map((viewer) => [viewer.id, viewer.render(bound.data)]);
    expect(drawn).toEqual([["line", "line of 4 points"], ["spark", "spark 12.5 14 3 4"], ["table", "table of 4 rows"]]);
  });

  it("draws a second binding of the same source in other viewers, with no new code", () => {
    const byTeam: Binding = { source: SERIES.source, shape: "categories", map: { items: { fields: { name: "team", value: "cost" } } } };
    const bound = boundOf(bindRows(byTeam, COSTS));
    expect(viewersOf(viewers, bound.shape.id).map((viewer) => viewer.render(bound.data))).toEqual(["bars of 4", "table of 4 rows"]);
  });

  it("goes to the viewer of the shape type in a registry", () => {
    const registry = createRegistry<string>();
    registry.register(shapeType("time-series"), (ctx) => viewers[0]!.render(ctx.data as ShapeData));
    const bound = boundOf(bindRows(SERIES, COSTS));
    expect(dispatch(shaped(bound.shape.id, bound.data), { width: 10, height: 10 }, "root", { registry })).toBe("line of 4 points");
  });
});

describe("proposeBindings", () => {
  const plain: readonly SourceField[] = [{ name: "day", kind: "time" }, { name: "cost", kind: "number" }, { name: "team", kind: "text" }];
  const shapesOf = (fields: readonly SourceField[], shapes?: readonly Shape[]): string[] => proposeBindings(fields, shapes).map((p) => `${p.shape}:${p.score}`);
  const mapOf = (fields: readonly SourceField[], shape: string, shapes?: readonly Shape[]) => proposeBindings(fields, shapes).find((p) => p.shape === shape)?.map;

  it("gives each shape that the fields can fill, the best fit first", () => {
    expect(shapesOf(plain)).toEqual(["time-series:2", "categories:2", "figures:2", "distribution:1", "sequence:1", "options:1", "text:1", "tree:0", "table:0"]);
    expect(mapOf(plain, "time-series")).toEqual({ points: { fields: { time: "day", value: "cost" } } });
    expect(mapOf(plain, "table")).toEqual({ rows: { fields: {} } });
    expect(proposeBindings(plain)).toEqual(proposeBindings(plain));
  });

  it("gives nothing but the table for no fields", () => {
    expect(shapesOf([])).toEqual(["table:0"]);
  });

  it("puts a fit of the role above a fit of the kind, and a fit of the name above the two", () => {
    const hinted: SourceField[] = [{ name: "day", kind: "time", role: "time" }, { name: "cost", kind: "number", role: "measure" }, { name: "team", kind: "text", role: "dimension" }];
    expect(shapesOf(hinted).slice(0, 3)).toEqual(["time-series:9", "categories:6", "figures:4"]);
    expect(mapOf(hinted, "time-series")).toEqual({ points: { fields: { time: "day", value: "cost", series: "team" } } });

    const named: SourceField[] = [{ name: "label", kind: "text" }, { name: "name", kind: "text" }, { name: "value", kind: "number" }, { name: "amount", kind: "number", role: "measure" }];
    // The field `value` has the name, so it comes before the field `amount`, which has only the role.
    expect(mapOf(named, "categories")).toEqual({ items: { fields: { name: "name", value: "value" } } });
    expect(shapesOf(named).slice(0, 4)).toEqual(["categories:10", "tree:10", "figures:10", "flow:9"]);
    expect(proposeBindings(named)[0]).toEqual({ shape: "categories", part: "items", score: 10, map: { items: { fields: { name: "name", value: "value" } } }, choices: { name: ["name", "label"], value: ["value", "amount"] }, partChoices: { items: { name: ["name", "label"], value: ["value", "amount"] } } });
  });

  it("gives an optional field of a shape only a field of its name or its role", () => {
    const fields: SourceField[] = [{ name: "id", kind: "text" }, { name: "boss", kind: "text", role: "ref" }, { name: "size", kind: "number" }, { name: "label", kind: "text" }];
    expect(mapOf(fields, "tree")).toEqual({ nodes: { fields: { id: "id", parent: "boss", label: "label" } } });
  });

  it("does not give an optional field a field of its role when the part has two fields of that role", () => {
    // The fields `lo` and `hi` are measures, as `value` is. A second measure of the source is not a low end.
    const fields: SourceField[] = [{ name: "title", kind: "text", role: "label" }, { name: "cost", kind: "number", role: "measure" }, { name: "sales", kind: "number", role: "measure" }, { name: "lo", kind: "number" }];
    expect(mapOf(fields, "figures")).toEqual({ figures: { fields: { label: "title", value: "cost", lo: "lo" } } });
  });

  it("gives a number to a time only with the role time", () => {
    const at = (role?: FieldRole): SourceField[] => [{ name: "at", kind: "number", ...(role === undefined ? {} : { role }) }, { name: "n", kind: "number" }];
    expect(mapOf(at(), "time-series")).toBeUndefined();
    expect(mapOf(at("time"), "time-series")).toEqual({ points: { fields: { time: "at", value: "n" } } });
  });

  it("gives an optional source field only to an optional field of a shape", () => {
    const fields: SourceField[] = [{ name: "value", kind: "number", optional: true }, { name: "label", kind: "text" }, { name: "point", kind: "point" }];
    expect(mapOf(fields, "distribution")).toBeUndefined();
    expect(mapOf(fields, "places")).toEqual({ places: { fields: { point: "point", value: "value", label: "label" } } });
  });

  it("finds a map when the first choice of a field blocks another field", () => {
    // The id takes the text first. The title then needs the text, so the id moves to the number.
    const fields: SourceField[] = [{ name: "name", kind: "text" }, { name: "cost", kind: "number" }];
    expect(mapOf(fields, "options")).toEqual({ options: { fields: { id: "cost", title: "name" } } });
  });

  const part = (fields: [name: string, kind: FieldKind, optional?: boolean][]): Shape => ({
    id: "custom",
    title: "Custom",
    description: "A shape of a test.",
    parts: [{ name: "rows", description: "A row.", fields: fields.map(([name, kind, optional]) => ({ name, kind, role: "label" as const, description: "A field.", ...(optional ? { optional } : {}) })) }],
  });

  it("takes the source field of an optional field for a required field", () => {
    const shape = part([["a", "text"], ["x", "text", true]]);
    expect(mapOf([{ name: "x", kind: "text" }], "custom", [shape])).toEqual({ rows: { fields: { a: "x" } } });
    // With a second field, the optional field keeps the field of its name.
    expect(mapOf([{ name: "x", kind: "text" }, { name: "y", kind: "text" }], "custom", [shape])).toEqual({ rows: { fields: { a: "y", x: "x" } } });
  });

  it("moves a chain of fields to fill the last one", () => {
    // The time needs `ms`, which the number has. The number moves to `count`, and the key moves from `count` to `who`.
    const shape = part([["n", "number"], ["k", "key"], ["at", "time"]]);
    const fields: SourceField[] = [{ name: "ms", kind: "number", role: "time" }, { name: "count", kind: "number" }, { name: "who", kind: "text" }];
    expect(mapOf(fields, "custom", [shape])).toEqual({ rows: { fields: { n: "count", k: "who", at: "ms" } } });
    expect(mapOf(fields.slice(0, 2), "custom", [shape])).toBeUndefined();
  });

  it("does not propose a shape with two required parts", () => {
    const fields: SourceField[] = [{ name: "id", kind: "key" }, { name: "source", kind: "key" }, { name: "target", kind: "key" }];
    expect(proposeBindings(fields).map((p) => p.shape)).not.toContain("graph");
  });

  const kinds: readonly FieldKind[] = ["number", "text", "key", "time", "point"];
  const roles: readonly FieldRole[] = ["measure", "dimension", "time", "id", "ref", "position", "label"];
  const sourceFields: fc.Arbitrary<SourceField[]> = fc.uniqueArray(
    fc.record({ name: fc.constantFrom("id", "time", "value", "name", "label", "a", "b", "c", "d"), kind: fc.constantFrom(...kinds), role: fc.option(fc.constantFrom(...roles), { nil: undefined }), optional: fc.boolean() }),
    { maxLength: 7, selector: (field) => field.name },
  ).map((fields) => fields.map(({ role, optional, ...field }) => ({ ...field, ...(role === undefined ? {} : { role }), ...(optional ? { optional } : {}) })));

  /** This function tells, by a search of each choice, if the source fields can fill each required field. */
  const canFill = (required: readonly { kind: FieldKind }[], fields: readonly SourceField[]): boolean => {
    if (required.length === 0) return true;
    const [first, ...rest] = required;
    return fields.some((s, i) => !s.optional && (s.kind === first!.kind || (first!.kind === "key" && (s.kind === "text" || s.kind === "number")) || (first!.kind === "time" && s.kind === "number" && s.role === "time")) && canFill(rest, fields.filter((_, j) => j !== i)));
  };

  it("proposes a shape with one required part when, and only when, the fields can fill its required fields", async () => {
    const customShape = fc.array(fc.tuple(fc.constantFrom("id", "time", "value", "name", "p", "q", "r"), fc.constantFrom(...kinds), fc.boolean()), { minLength: 1, maxLength: 5 }).map((fields) => part(fields.filter(([name], i) => fields.findIndex(([other]) => other === name) === i)));
    await fc.assert(
      fc.property(sourceFields, customShape, (fields, custom) => {
        for (const shape of [...SHAPES, custom]) {
          const required = shape.parts.filter((p) => !p.optional);
          const proposal = proposeBindings(fields, [shape])[0];
          // Flat fields cannot make the nested values of a document.
          const possible = shape.schema === undefined && required.length === 1 && canFill(required[0]!.fields.filter((f) => !f.optional), fields);
          if ((proposal !== undefined) !== possible) return false;
        }
        return true;
      }),
    );
  });

  it("gives maps that pass the check of a binding, with each source field in one place", async () => {
    await fc.assert(
      fc.property(sourceFields, (fields) => {
        const proposals = proposeBindings(fields);
        return proposals.every((proposal, i) => {
          const used = Object.values(proposal.map).flatMap((partMap) => Object.values(partMap.fields));
          const names = fields.map((field) => field.name);
          const sorted = i === 0 || proposals[i - 1]!.score >= proposal.score;
          const choices = Object.entries(proposal.map[proposal.part]!.fields).every(([name, sourceField]) => proposal.choices[name]!.includes(sourceField));
          return sorted && choices && new Set(used).size === used.length && used.every((name) => names.includes(name)) && checkBinding({ source: { kind: "any", name: "any" }, shape: proposal.shape, map: proposal.map }).tag === "ok";
        });
      }),
    );
  });
});

describe("proposeBindings: the hints of a list", () => {
  const visits: readonly SourceField[] = [{ name: "day", kind: "time", role: "time" }, { name: "visits", kind: "number", role: "measure" }, { name: "weekday", kind: "text", role: "label" }];
  const shapesOf = (source: Parameters<typeof proposeBindings>[0], shapes?: readonly Shape[]): string[] => proposeBindings(source, shapes).map((p) => p.shape);

  it("does not propose a part of one row for a list of many rows", () => {
    expect(shapesOf(visits)).toContain("text");
    const many = shapesOf({ rows: "many", fields: visits });
    expect(many).not.toContain("text");
    expect(many).toEqual(shapesOf(visits).filter((shape) => shape !== "text"));
  });

  it("does not propose a part of two rows or more for a list of one row", () => {
    const pairs: Shape = { id: "pairs", title: "Pairs", description: "A shape of a test.", parts: [{ name: "rows", description: "A row.", minRows: 2, fields: [{ name: "text", kind: "text", role: "label", description: "A field." }] }] };
    const fields: SourceField[] = [{ name: "text", kind: "text" }];
    expect(shapesOf(fields, [pairs, shapeById("text")!])).toEqual(["pairs", "text"]);
    expect(shapesOf({ rows: "one", fields }, [pairs, shapeById("text")!])).toEqual(["text"]);
    expect(shapesOf({ rows: "many", fields }, [pairs, shapeById("text")!])).toEqual(["pairs"]);
  });

  it("puts the key of the rows of the list into the map", () => {
    const proposal = proposeBindings({ from: "rows", rows: "many", fields: visits })[0]!;
    expect(proposal.map).toEqual({ points: { from: "rows", fields: { time: "day", value: "visits" } } });
    const bound = bindRows({ source: { kind: "any", name: "any" }, shape: proposal.shape, map: proposal.map }, { rows: [{ day: 0, visits: 3 }] });
    expect(boundOf(bound).data).toEqual({ points: [{ time: 0, value: 3 }] });
  });

  it("gives the same proposals for the fields of a list, the list and a schema of the list", () => {
    const list: SourceList = { fields: visits };
    expect(proposeBindings(list)).toEqual(proposeBindings(visits));
    expect(proposeBindings({ lists: [list] })).toEqual(proposeBindings(visits));
  });

  it("gives no proposal from a list whose key is not a name", () => {
    expect(proposeBindings({ from: " ", fields: visits })).toEqual([]);
  });
});

describe("proposeBindings: a source with more than one list", () => {
  const nodes: SourceList = { from: "nodes", rows: "many", fields: [{ name: "id", kind: "text", role: "id" }, { name: "name", kind: "text", role: "label" }] };
  const edges: SourceList = { from: "edges", rows: "many", fields: [{ name: "from", kind: "text", role: "ref" }, { name: "to", kind: "text", role: "ref" }, { name: "calls", kind: "number", role: "measure" }] };

  it("proposes a graph from a list of nodes and a list of edges", () => {
    const proposal = proposeBindings({ lists: [nodes, edges] }).find((p) => p.shape === "graph")!;
    expect(proposal.map).toEqual({
      nodes: { from: "nodes", fields: { id: "id", label: "name" } },
      edges: { from: "edges", fields: { source: "from", target: "to", weight: "calls" } },
    });
    expect(proposal.part).toBe("nodes");
    // The nodes: id 6 (name, role) and label 3 (role, kind). The edges: source 2 and target 2 (role), weight 3.
    expect(proposal.score).toBe(6 + 3 + 2 + 2 + 3);
    expect(Object.keys(proposal.partChoices)).toEqual(["nodes", "edges"]);
    const output = { nodes: [{ id: "a", name: "A" }, { id: "b", name: "B" }], edges: [{ from: "a", to: "b", calls: 4 }] };
    const bound = boundOf(bindRows({ source: { kind: "any", name: "any" }, shape: "graph", map: proposal.map }, output));
    expect(bound.data["edges"]).toEqual([{ source: "a", target: "b", weight: 4 }]);
  });

  it("does not propose a graph from one list, or from two lists with the same key", () => {
    expect(proposeBindings(nodes).map((p) => p.shape)).not.toContain("graph");
    expect(proposeBindings({ lists: [nodes, { ...edges, from: "nodes" }] }).map((p) => p.shape)).not.toContain("graph");
  });

  it("fills the measures of the options from a second list", () => {
    const options: SourceList = { from: "plans", fields: [{ name: "id", kind: "text", role: "id" }, { name: "title", kind: "text", role: "label" }] };
    const measures: SourceList = { from: "costs", fields: [{ name: "plan", kind: "text", role: "ref" }, { name: "name", kind: "text", role: "dimension" }, { name: "value", kind: "number", role: "measure" }] };
    const proposal = proposeBindings({ lists: [options, measures] }).find((p) => p.shape === "options")!;
    expect(proposal.map).toEqual({ options: { from: "plans", fields: { id: "id", title: "title" } }, measures: { from: "costs", fields: { option: "plan", name: "name", value: "value" } } });
    // With one list, the measures stay out of the map.
    expect(proposeBindings(options).find((p) => p.shape === "options")!.map).toEqual({ options: { from: "plans", fields: { id: "id", title: "title" } } });
  });

  it("gives one proposal for each shape, from the list with the best fit", () => {
    const plain: SourceList = { from: "a", fields: [{ name: "t", kind: "time" }, { name: "n", kind: "number" }] };
    const named: SourceList = { from: "b", fields: [{ name: "time", kind: "time", role: "time" }, { name: "value", kind: "number" }] };
    const series = proposeBindings({ lists: [plain, named] }).filter((p) => p.shape === "time-series");
    expect(series.map((p) => p.map)).toEqual([{ points: { from: "b", fields: { time: "time", value: "value" } } }]);
  });

  const kinds: readonly FieldKind[] = ["number", "text", "key", "time"];
  const roles: readonly FieldRole[] = ["measure", "dimension", "time", "id", "ref", "label"];
  const list = (from: string): fc.Arbitrary<SourceList> =>
    fc
      .record({
        rows: fc.constantFrom(undefined, "one", "many"),
        fields: fc.uniqueArray(fc.record({ name: fc.constantFrom("id", "time", "value", "name", "source", "target", "option", "a"), kind: fc.constantFrom(...kinds), role: fc.option(fc.constantFrom(...roles), { nil: undefined }) }), {
          maxLength: 5,
          selector: (field) => field.name,
        }),
      })
      .map(({ rows, fields }) => ({ from, ...(rows === undefined ? {} : { rows }), fields: fields.map(({ role, ...field }) => ({ ...field, ...(role === undefined ? {} : { role }) })) }));
  const schemas = fc.tuple(list("x"), list("y"), fc.constantFrom("y", "x")).map(([x, y, key]) => ({ lists: [x, { ...y, from: key }] }));

  it("gives maps that pass the check, with a different key for each part and the rows that each part accepts", async () => {
    await fc.assert(
      fc.property(schemas, ({ lists }) => {
        const proposals = proposeBindings({ lists });
        return proposals.every((proposal, i) => {
          const shape = shapeById(proposal.shape)!;
          const keys = Object.values(proposal.map).map((partMap) => partMap.from);
          const rows = Object.entries(proposal.map).every(([name, partMap]) => {
            const part = shape.parts.find((p) => p.name === name)!;
            // Two lists can have the same key. One of them fills the part.
            return lists.some(({ from, rows: hint }) => from === partMap.from && (hint === undefined || (hint === "one" ? (part.maxRows ?? 1) >= 1 && (part.minRows ?? 0) <= 1 : (part.maxRows ?? 2) >= 2)));
          });
          const sorted = i === 0 || proposals[i - 1]!.score >= proposal.score;
          const required = shape.parts.every((part) => part.optional || proposal.map[part.name] !== undefined);
          return sorted && rows && required && new Set(keys).size === keys.length && checkBinding({ source: { kind: "any", name: "any" }, shape: proposal.shape, map: proposal.map }).tag === "ok";
        });
      }),
    );
  });

  it("gives the proposals of one list among the proposals of the schema, with a fit as high or higher", async () => {
    await fc.assert(
      fc.property(schemas, ({ lists }) => {
        const all = proposeBindings({ lists });
        return lists.every((one) => proposeBindings(one).every((proposal) => (all.find((p) => p.shape === proposal.shape)?.score ?? -1) >= proposal.score));
      }),
    );
  });
});

describe("proposeBindings: a field with a path", () => {
  const FIELDS: readonly SourceField[] = [
    { name: "day", kind: "time", role: "time" },
    { name: "usd", kind: "number", role: "measure", path: "/cost/usd" },
    { name: "series", kind: "text", path: "/cost/by/0/team" },
  ];

  it("puts the path into the paths of the map, and the name into the choices", () => {
    const proposal = proposeBindings(FIELDS).find((p) => p.shape === "time-series")!;
    expect(proposal.map).toEqual({ points: { fields: { time: "day" }, paths: { value: "/cost/usd", series: "/cost/by/0/team" } } });
    expect(proposal.choices).toMatchObject({ value: ["usd"], series: ["series"] });
  });

  it("gives a proposal that reads the nested values", () => {
    const { shape, map } = proposeBindings(FIELDS).find((p) => p.shape === "time-series")!;
    const bound = boundOf(bindRows({ source: { kind: "query", name: "runs" }, shape, map }, [{ day: "2026-12-01", cost: { usd: 2, by: [{ team: "build" }] } }]));
    expect(bound.data).toEqual({ points: [{ time: Date.parse("2026-12-01"), value: 2, series: "build" }] });
  });

  it("does not use a field with a bad path", () => {
    for (const path of ["cost/usd", ""]) {
      const shapes = proposeBindings([FIELDS[0]!, { ...FIELDS[1]!, path }]).map((p) => p.shape);
      expect(shapes).not.toContain("time-series");
    }
  });
});

describe("the example of the README", () => {
  const binding: Binding = {
    source: { kind: "collection", name: "costs", args: { team: { $state: "team" } } },
    shape: "time-series",
    map: { points: { from: "rows", fields: { time: "day", value: "cost" } } },
  };

  it("gives the results that the comments of the example show", () => {
    expect(checkBinding(binding).tag).toBe("ok");
    const bound = bindRows(binding, { rows: [{ day: "2026-12-01T00:00:00Z", cost: 12 }, { day: "2026-12-02T00:00:00Z", cost: "13" }] });
    expect(bindErrorText(errorOf(bound))).toBe('$.points[1].value (source field "cost"): expected number, found string');
    const fields: SourceField[] = [{ name: "day", kind: "time", role: "time" }, { name: "cost", kind: "number", role: "measure" }];
    expect(proposeBindings(fields)[0]?.map).toEqual({ points: { fields: { time: "day", value: "cost" } } });
    const graph = proposeBindings({
      lists: [
        { from: "nodes", rows: "many", fields: [{ name: "id", kind: "text", role: "id" }] },
        { from: "edges", rows: "many", fields: [{ name: "from", kind: "text", role: "ref" }, { name: "to", kind: "text", role: "ref" }] },
      ],
    }).find((p) => p.shape === "graph")?.map;
    expect(graph).toEqual({ nodes: { from: "nodes", fields: { id: "id" } }, edges: { from: "edges", fields: { source: "from", target: "to" } } });
  });

  it("follows the collection with the team of the state", () => {
    const requests: SourceRequest[] = [];
    const shapes: string[] = [];
    const stop = bindLive(
      binding,
      {
        collection: {
          read: () => ({ rows: [] }),
          subscribe: (request, emit) => {
            requests.push(request);
            emit({ rows: [{ day: 0, cost: 1 }] });
            return () => {};
          },
        },
      },
      { state: { team: "web" } },
      (result) => {
        shapes.push(boundOf(result).shape.id);
      },
    );
    stop();
    expect(requests).toEqual([{ kind: "collection", name: "costs", args: { team: "web" } }]);
    expect(shapes).toEqual(["time-series"]);
  });
});
