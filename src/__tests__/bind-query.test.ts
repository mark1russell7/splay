import * as filters from "@procedures/client/query";
import { QUERY_ATTRIBUTES, QUERY_SPAN } from "@mark1russell7/coeval/query";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import * as fc from "fast-check";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bindErrorText, bindRows, type Binding, type Step } from "../bind.js";
import { checkQueryStep, queryProblemsText, queryStep, type FilterLanguage } from "../bind-query.js";

/** The rows of the source: the cost of each run at a site. The third row has no cost, and the last cost is a text. */
const RUNS = [
  { site: "north", cost: 5, day: "2026-12-01", note: "a" },
  { site: "south", cost: 3, day: "2026-12-01" },
  { site: "north", day: "2026-12-02" },
  { site: "west", cost: 9, day: "2026-12-02" },
  { site: "south", cost: 4, day: "2026-12-03" },
  { site: "west", cost: "9", day: "2026-12-03" },
];
const COLUMNS = [
  { name: "site", type: "text" },
  { name: "cost", type: "number" },
  { name: "day", type: "date" },
];

const programOf = (query: Record<string, unknown>, columns: unknown = COLUMNS): Step["program"] => ({ columns, query: { format: "query/1", from: { table: "rows" }, ...query } });
const run = (query: Record<string, unknown>, state: Record<string, unknown> = {}, rows: readonly unknown[] = RUNS): unknown => {
  const result = queryStep({ filters })({ program: programOf(query), limit: 100 }, rows, { state, part: "rows" });
  return result.tag === "ok" ? result.value : result.error;
};
const sites = (query: Record<string, unknown>, state?: Record<string, unknown>): unknown => {
  const rows = run(query, state);
  return Array.isArray(rows) ? rows.map((row: { site?: string }) => row.site) : rows;
};
const problemsOf = (program: unknown): readonly string[] => {
  const checked = checkQueryStep(program, filters);
  return checked.tag === "ok" ? [] : checked.error.map((one) => one.path);
};

describe("queryStep: the rows of a query", () => {
  it("filters the rows, takes the prefix off each name, and leaves out a cell with no value", () => {
    expect(run({ where: { "rows.day": { $gte: "2026-12-02" } } })).toEqual([
      { site: "north", day: "2026-12-02" },
      { site: "west", cost: 9, day: "2026-12-02" },
      { site: "south", cost: 4, day: "2026-12-03" },
      { site: "west", day: "2026-12-03" },
    ]);
  });

  it("sorts the rows, and gives the top rows with a limit of the query", () => {
    expect(run({ where: { "rows.cost": { $exists: true } }, order: [{ column: "rows.cost", direction: "desc" }], select: [{ column: "rows.site" }, { column: "rows.cost", as: "spent" }], limit: 2 })).toEqual([
      { site: "west", spent: 9 },
      { site: "north", spent: 5 },
    ]);
  });

  it("groups the rows with totals", () => {
    expect(run({ group: { by: ["rows.site"], totals: [{ as: "spent", fn: "sum", column: "rows.cost" }, { as: "runs", fn: "count" }] } })).toEqual([
      { site: "north", spent: 5, runs: 2 },
      { site: "south", spent: 7, runs: 2 },
      { site: "west", spent: 9, runs: 2 },
    ]);
  });

  it("keeps the short name of a table other than rows", () => {
    const joined = run({ joins: [{ table: "rows", as: "same", on: [{ left: "rows._id", right: "same._id" }] }], select: [{ column: "rows.site" }, { column: "same.cost" }], limit: 1 });
    expect(joined).toEqual([{ site: "north", "same.cost": 5 }]);
  });
});

describe("queryStep: the page state", () => {
  const PICKED = { where: { "rows.site": { $state: "picked" } } };

  it("puts a value of the state into a condition", () => {
    expect(sites(PICKED, { picked: "west" })).toEqual(["west", "west"]);
    expect(sites({ where: { "rows.cost": { $gte: { $state: "least" }, $lt: { $state: "most" } } } }, { least: 4, most: 9 })).toEqual(["north", "south"]);
    expect(sites({ where: { "rows.site": { $in: { $state: "some" } } } }, { some: ["north", "west"] })).toEqual(["north", "north", "west", "west"]);
    expect(sites({ where: { "rows.site": { $not: { $eq: { $state: "picked" } } } } }, { picked: "west" })).toEqual(["north", "south", "north", "south"]);
  });

  it("removes the condition of a field with the value null, so nothing picked shows each row", () => {
    const all = RUNS.map((row) => row.site);
    expect(sites(PICKED, { picked: null })).toEqual(all);
    expect(sites({ where: { "rows.site": { $not: { $eq: { $state: "picked" } } } } }, { picked: null })).toEqual(all);
    expect(sites({ where: { $and: [{ "rows.site": { $state: "picked" } }] } }, { picked: null })).toEqual(all);
    expect(sites({ where: { $nor: [{ "rows.site": { $state: "picked" } }] } }, { picked: null })).toEqual(all);
    // The other conditions stay: the other end of a range, the other member of a list and the other column.
    expect(sites({ where: { "rows.cost": { $gte: { $state: "least" }, $lt: { $state: "most" } } } }, { least: null, most: 5 })).toEqual(["south", "south"]);
    expect(sites({ where: { $or: [{ "rows.site": { $state: "picked" } }, { "rows.site": "west" }] } }, { picked: null })).toEqual(["west", "west"]);
    expect(sites({ where: { "rows.site": { $state: "picked" }, "rows.day": "2026-12-01" } }, { picked: null })).toEqual(["north", "south"]);
  });

  it("reads a null of the document as no value, and not as a condition to remove", () => {
    expect(sites({ where: { "rows.cost": null } })).toEqual(["north", "west"]);
  });

  it("reads the state in each query of a set", () => {
    const query = { select: [{ column: "rows.site" }], where: { "rows.site": { $state: "a" } }, sets: [{ op: "union", query: { from: { table: "rows" }, select: [{ column: "rows.site" }], where: { "rows.site": { $state: "b" } } } }] };
    expect(sites(query, { a: "north", b: "west" })).toEqual(["north", "west"]);
  });

  it("gives an error for a name that the state does not have", () => {
    expect(sites(PICKED, {})).toBe('/query/where/rows.site: the page state has no field "picked".');
    expect(sites(PICKED, { picked: undefined })).toBe('/query/where/rows.site: the page state has no field "picked".');
    expect(sites({ where: { "rows.site": { $state: "constructor" } } }, {})).toBe('/query/where/rows.site: the page state has no field "constructor".');
  });

  it("refuses a record of the state, because its keys can be operators", () => {
    expect(sites(PICKED, { picked: { $ne: "north" } })).toMatch(/^\/query\/where\/rows\.site: the field "picked" of the page state is not a text/);
    expect(sites({ where: { "rows.site": { $in: { $state: "some" } } } }, { some: [{ $ne: "north" }] })).toMatch(/^\/query\/where\/rows\.site\/\$in: the field "some"/);
  });

  it("names the condition whose value has the wrong type", () => {
    expect(sites({ where: { "rows.cost": { $gte: { $state: "least" } } } }, { least: "4" })).toMatch(/^\/query\/where\/rows\.cost\/\$gte: the column is of the type number/);
  });
});

describe("queryStep: the limits", () => {
  it("stops a query at the time budget of the step", () => {
    let time = 0;
    const runner = queryStep({ filters, now: () => (time += 5) });
    const program = programOf({});
    expect(runner({ program, limit: 100, budgetMs: 1000 }, RUNS, { state: {}, part: "rows" }).tag).toBe("ok");
    expect(runner({ program, limit: 100, budgetMs: 12 }, RUNS, { state: {}, part: "rows" })).toEqual({ tag: "err", error: "the query used all of its time. Make it smaller." });
  });

  it("has a clock of the platform by default", () => {
    expect(queryStep({ filters })({ program: programOf({}), limit: 100, budgetMs: 60_000 }, RUNS, { state: {}, part: "rows" }).tag).toBe("ok");
  });

  it("gives the guard of 10,000 rows as an error", () => {
    const rows = Array.from({ length: 10_001 }, (_, i) => ({ site: "north", cost: i }));
    expect(run({ limit: 1 }, {}, rows)).toMatch(/^a step of the query has more than 10000 rows/);
    expect(run({ limit: 1 }, {}, rows.slice(1))).toEqual([{ site: "north", cost: 1 }]);
  });

  it("refuses a row that is not a record", () => {
    expect(run({}, {}, [RUNS[0], 4])).toBe("row 1 is not a record.");
  });
});

describe("checkQueryStep", () => {
  it("gives the columns of the result with no rows and no state", () => {
    const program = programOf({ where: { "rows.site": { $state: "picked" }, "rows.cost": { $gt: { $state: "least" } } }, group: { by: ["rows.site"], totals: [{ as: "spent", fn: "sum", column: "rows.cost" }] } });
    expect(checkQueryStep(program, filters)).toEqual({ tag: "ok", value: { program, columns: [{ name: "site", type: "text" }, { name: "spent", type: "number" }] } });
  });

  it.each<[string, unknown, string]>([
    ["a program that is not a record", 4, ""],
    ["another field of the program", { ...programOf({}), limit: 4 }, "/limit"],
    ["no columns", programOf({}, []), "/columns"],
    ["a column that is not a record", programOf({}, ["site"]), "/columns/0"],
    ["a column with a path in its name", programOf({}, [{ name: "a.b", type: "text" }]), "/columns/0/name"],
    ["a column two times", programOf({}, [COLUMNS[0], COLUMNS[0]]), "/columns/1/name"],
    ["a column of no type", programOf({}, [{ name: "site", type: "texts" }]), "/columns/0/type"],
    ["another field of a column", programOf({}, [{ name: "site", type: "text", title: "Site" }]), "/columns/0/title"],
    ["no query", { columns: COLUMNS }, "/query"],
    ["a query of another format", { columns: COLUMNS, query: { format: "query/2", from: { table: "rows" } } }, "/query/format"],
    ["another table", { columns: COLUMNS, query: { format: "query/1", from: { table: "orders" } } }, "/query/from/table"],
    ["an unknown column with a reference", programOf({ where: { "rows.colour": { $state: "picked" } } }), "/query/where/rows.colour"],
    ["an unknown column with an order and a reference", programOf({ where: { "rows.colour": { $gt: { $state: "picked" } } } }), "/query/where/rows.colour"],
    ["an unknown operator with a reference", programOf({ where: { "rows.site": { $like: { $state: "picked" } } } }), "/query/where/rows.site/$like"],
    ["a bad value next to a reference", programOf({ where: { "rows.cost": { $eq: "x", $gt: { $state: "least" } } } }), "/query/where/rows.cost/$eq"],
    ["a computed column with the name of an input column", programOf({ compute: [{ as: "cost", value: { value: 1 } }] }), "/query/compute/0/as"],
    ["a total with the name of an input column", programOf({ group: { by: ["rows.site"], totals: [{ as: "cost", fn: "sum", column: "rows.cost" }] } }), "/query/group/totals/0/as"],
    ["a computed column of the groups with the name of an input column", programOf({ group: { by: ["rows.site"], compute: [{ as: "cost", value: { value: 1 } }] } }), "/query/group/compute/0/as"],
    ["such a name in a set", programOf({ sets: [{ op: "union", query: { from: { table: "rows" }, compute: [{ as: "cost", value: { value: 1 } }] } }] }), "/query/sets/0/query/compute/0/as"],
    ["two columns of the result with one name", programOf({ select: [{ column: "rows.site", as: "day" }, { column: "rows.day" }] }), "/query"],
    ["a reference in place of the filter", programOf({ where: { $state: "picked" } }), "/query/where"],
    ["a reference in place of a list of filters", programOf({ where: { $or: { $state: "picked" } } }), "/query/where/$or"],
    ["a reference in a list of values", programOf({ where: { "rows.site": { $in: [{ $state: "picked" }] } } }), "/query/where/rows.site/$in/0"],
    ["a reference in place of the operators of $not", programOf({ where: { "rows.site": { $not: { $state: "picked" } } } }), "/query/where/rows.site/$not"],
    ["a reference in having", programOf({ group: { by: ["rows.site"], having: { "rows.site": { $state: "picked" } } } }), "/query/group/having/rows.site"],
    ["a reference with a second key", programOf({ where: { "rows.site": { $state: "picked", $eq: "a" } } }), "/query/where/rows.site"],
    ["a reference with no name", programOf({ where: { "rows.site": { $eq: { $state: "" } } } }), "/query/where/rows.site/$eq"],
  ])("refuses %s", (_name, program, path) => {
    expect(problemsOf(program)).toEqual([path]);
    // The runner refuses each such program also, and it does not throw.
    const ran = queryStep({ filters })({ program: program as Step["program"], limit: 10 }, RUNS, { state: { picked: "a", least: 1 }, part: "rows" });
    expect(ran.tag).toBe("err");
  });

  it("does not throw for any value", async () => {
    await fc.assert(fc.property(fc.anything(), fc.anything(), (columns, query) => ["ok", "err"].includes(checkQueryStep({ columns, query }, filters).tag)), { seed: seedOf("splay bind-query: any value"), numRuns: 200 });
  });

  it("gives the text of the problems, one line for each", () => {
    expect(queryProblemsText([{ path: "", problem: "one." }, { path: "/query", problem: "two." }])).toBe("one.\n/query: two.");
  });
});

describe("queryStep: the properties", () => {
  const rows = fc.array(fc.record({ site: fc.constantFrom("a", "b", "c"), cost: fc.integer({ min: -9, max: 9 }) }, { requiredKeys: ["site"] }), { maxLength: 30 });

  it("gives the same rows as a filter of the list, for a picked site and for none", async () => {
    await fc.assert(
      fc.property(rows, fc.constantFrom("a", "b", null), (list, picked) => {
        expect(run({ where: { "rows.site": { $state: "picked" } } }, { picked }, list)).toEqual(list.filter((row) => picked === null || row.site === picked));
      }),
      { seed: seedOf("splay bind-query: filter"), numRuns: 200 },
    );
  });

  it("gives groups whose totals have the sum of the list, and changes no row", async () => {
    await fc.assert(
      fc.property(rows, (list) => {
        const before = structuredClone(list);
        const groups = run({ group: { by: ["rows.site"], totals: [{ as: "spent", fn: "sum", column: "rows.cost" }, { as: "n", fn: "count" }] } }, {}, list) as { site: string; spent?: number; n: number }[];
        expect(groups.reduce((sum, group) => sum + (group.spent ?? 0), 0)).toBe(list.reduce((sum, row) => sum + (row.cost ?? 0), 0));
        expect(groups.map((group) => group.site)).toEqual([...new Set(list.map((row) => row.site))]);
        expect(groups.reduce((sum, group) => sum + group.n, 0)).toBe(list.length);
        expect(list).toEqual(before);
      }),
      { seed: seedOf("splay bind-query: group"), numRuns: 200 },
    );
  });
});

describe("a binding with a query step", () => {
  const binding: Binding = {
    source: { kind: "list", name: "runs" },
    shape: "categories",
    map: { items: { fields: { name: "site", value: "spent" } } },
    steps: [
      {
        program: programOf({ where: { "rows.site": { $state: "picked" } }, group: { by: ["rows.site"], totals: [{ as: "spent", fn: "sum", column: "rows.cost" }] }, order: [{ column: "spent", direction: "desc" }] }),
        limit: 2,
      },
    ],
  };

  it("gives the data of the shape and the cut of the step", () => {
    const bound = bindRows(binding, RUNS, { runStep: queryStep({ filters }), state: { picked: null } });
    expect(bound).toMatchObject({ tag: "ok", value: { data: { items: [{ name: "west", value: 9 }, { name: "south", value: 7 }] }, cuts: [{ step: 0, limit: 2, total: 3 }] } });
  });

  it("gives the problem of the program as the cause of the error", () => {
    const bound = bindRows(binding, RUNS, { runStep: queryStep({ filters }) });
    expect(bound.tag === "err" && bindErrorText(bound.error)).toBe('binding $.steps[0]: expected rows from the step runner, found string: /query/where/rows.site: the page state has no field "picked".');
  });
});

describe("the telemetry of a step", () => {
  const capture = captureTelemetry();
  let unregister: () => void;
  beforeAll(() => {
    unregister = capture.register();
  });
  beforeEach(() => capture.reset());
  afterAll(async () => {
    unregister();
    await capture.shutdown();
  });

  it("has one span for each evaluation, with the counts and no name or value of a row", async () => {
    run({ where: { "rows.site": { $state: "picked" } } }, { picked: "west" });
    const spans = await capture.spans();
    expect(spans.map((span) => [span.name, span.attributes])).toEqual([
      [QUERY_SPAN, { [QUERY_ATTRIBUTES.outcome]: "done", [QUERY_ATTRIBUTES.tables]: 1, [QUERY_ATTRIBUTES.rowsRead]: 6, [QUERY_ATTRIBUTES.rows]: 2 }],
    ]);
    expect(QUERY_SPAN).toBe("coeval.query.evaluate");
    expect(JSON.stringify(spans.map((span) => span.attributes))).not.toMatch(/west|site/);
  });

  it("has the outcome of a query that a limit stopped, and an error status for a filter language that throws", async () => {
    queryStep({ filters, now: ((time) => () => (time += 5))(0) })({ program: programOf({}), limit: 1, budgetMs: 1 }, RUNS, { state: {}, part: "rows" });
    const broken: FilterLanguage = {
      ...filters,
      compileSelector: () => {
        throw new RangeError("west");
      },
    };
    expect(() => queryStep({ filters: broken })({ program: programOf({ where: { "rows.site": "west" } }), limit: 1 }, RUNS, { state: {}, part: "rows" })).toThrow(RangeError);
    const spans = await capture.spans();
    expect(spans.map((span) => span.attributes[QUERY_ATTRIBUTES.outcome])).toEqual(["stopped", "error"]);
    expect(spans[1]!.status.code).toBe(2);
  });
});
