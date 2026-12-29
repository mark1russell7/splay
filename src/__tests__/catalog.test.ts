import { describe as group, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  SHAPE_SCORE,
  checkCatalog,
  checkRecord,
  checkRecordTests,
  describe,
  list,
  rank,
  resolveMajor,
  validate,
  type Catalog,
  type CatalogProblem,
  type ComponentRecord,
} from "../catalog.js";

// Sample records of the tests: a time series chart, a table, a timeline and a frame with no data. They are not in src.
const points = (n: number): { points: { time: number; value: number }[] } => ({ points: Array.from({ length: n }, (_, i) => ({ time: i * 60_000, value: i })) });

const chart: ComponentRecord = {
  id: "chart.time-series",
  version: "2.1.0",
  kind: "chart",
  places: ["reply", "page"],
  title: "Chart",
  hint: "Values over time: a trend, a cost or a rate.",
  icon: ["M1 13 L6 7 L10 10 L17 2"],
  layer: "chart",
  order: 30,
  accepts: [{ shape: "time-series", min: 2 }],
  props: {
    type: "object",
    required: ["title"],
    additionalProperties: false,
    properties: {
      title: { type: "string", minLength: 1 },
      unit: { type: "string" },
      // The limit "color slots 1 to 4" as JSON Schema.
      slots: { type: "integer", minimum: 1, maximum: 4 },
      band: { enum: ["none", "interval"] },
    },
  },
  actions: [{ event: "pick", payload: { type: "object", required: ["time"], properties: { time: { type: "number" } } }, says: "The reader picks one point." }],
  module: { href: "/shared/npm/@example/charts@2.1.0/time-series.js", export: "mount" },
  fits: [
    { words: ["trend", "cost", "rate"], weight: 2 },
    { words: ["number", "total"], weight: 1 },
  ],
  reply: { field: "chart", step: "draw" },
  preview: { props: { title: "Cost" }, rows: points(3) },
  tests: {
    fit: [
      { props: { title: "Cost", unit: "USD", slots: 4, band: "interval" }, rows: points(2) },
      { props: { title: "Runs", slots: 1 }, rows: { points: [{ time: "2026-12-01T00:00:00Z", value: 3, series: "a" }, { time: "2026-12-02", value: 4 }] } },
    ],
    misfit: [
      { props: { title: "Cost", slots: 5 }, rows: points(2), field: "/props/slots" },
      { props: { title: "Cost", slots: 0 }, rows: points(2), field: "/props/slots" },
      { props: { title: "Cost", band: "wide" }, rows: points(2), field: "/props/band" },
      { props: {}, rows: points(2), field: "/props/title" },
      { props: { title: "Cost" }, rows: { points: [{ time: 0, value: 1 }, { time: 1, value: "2" }] }, field: "/rows/points/1/value" },
      { props: { title: "Cost" }, rows: points(1), field: "/rows/points" },
    ],
  },
  majors: [{ major: 1, module: { href: "/shared/npm/@example/charts@1.4.0/time-series.js", export: "mount" }, props: { type: "object", properties: { name: { type: "string" } } } }],
  migrations: [
    {
      from: 0,
      steps: [
        { op: "move", from: "/name", path: "/title" },
        { op: "remove", path: "/legacy" },
        { op: "add", path: "/band", value: "none" },
      ],
    },
  ],
};

const table: ComponentRecord = {
  id: "table",
  version: "1.0.0",
  kind: "table",
  places: ["reply", "page"],
  title: "Table",
  hint: "Rows and columns, to compare values.",
  icon: ["M1 1 H17 V13 H1 Z", "M1 5 H17 M1 9 H17 M7 1 V13"],
  layer: "chart",
  order: 20,
  accepts: [{ shape: "table", min: 1 }],
  props: { type: "object", additionalProperties: false, properties: { ranked: { type: "boolean" } } },
  actions: [{ event: "select", payload: { type: "object", properties: { row: { type: "integer", minimum: 0 } } }, says: "The reader selects one row." }],
  module: { href: "/shared/components/table.js", export: "mount" },
  fits: [
    { words: ["compare", "options", "table"], weight: 1 },
    { words: ["number", "cost"], weight: 1 },
  ],
  preview: { props: {}, rows: { rows: [{ name: "a", cost: 1 }] } },
  tests: {
    fit: [{ props: { ranked: true }, rows: { rows: [{ any: 1 }, { other: "x" }] } }],
    misfit: [
      { props: { ranked: "yes" }, rows: { rows: [{ a: 1 }] }, field: "/props/ranked" },
      { props: {}, rows: { rows: [] }, field: "/rows/rows" },
      { props: {}, rows: { rows: [1] }, field: "/rows/rows/0" },
    ],
  },
};

const timeline: ComponentRecord = {
  id: "timeline",
  version: "1.2.0",
  kind: "sequence",
  places: ["reply", "ask"],
  title: "Timeline",
  hint: "What happens when: a plan, a history or a rollout.",
  icon: ["M1 7 H17", "M3 4 V10 M9 4 V10 M15 4 V10"],
  layer: "reply",
  order: 10,
  accepts: [{ shape: "sequence", min: 1, max: 50 }],
  props: { type: "object", properties: { title: { type: "string" } } },
  actions: [],
  module: { href: "/shared/components/timeline.js", export: "mountTimeline" },
  fits: [{ words: ["plan", "when", "schedule", "timeline", "rollout"], weight: 2 }],
  reply: { field: "timeline", step: "show" },
  preview: { props: { title: "Plan" }, rows: { items: [{ title: "Order", at: "2026-12-01", state: "done" }, { title: "Ship" }] } },
  tests: {
    fit: [{ props: {}, rows: { items: [{ title: "One step" }] } }],
    misfit: [
      { props: {}, rows: { items: [{ at: 1 }] }, field: "/rows/items/0/title" },
      { props: { title: 3 }, rows: { items: [{ title: "x" }] }, field: "/props/title" },
    ],
  },
};

const frame: ComponentRecord = {
  id: "frame",
  version: "0.3.0",
  kind: "frame",
  places: ["reply"],
  title: "Page",
  hint: "A sandboxed page with no access to the site.",
  icon: ["M1 1 H17 V13 H1 Z"],
  layer: "reply",
  order: 90,
  accepts: [],
  props: { type: "object", required: ["html"], properties: { html: { type: "string" } } },
  actions: [],
  module: { href: "/shared/rich-frame.js", export: "mount" },
  fits: [{ words: ["interactive", "demo"], weight: 3 }],
  preview: { props: { html: "<p>One page.</p>" } },
  tests: { fit: [{ props: { html: "" } }], misfit: [{ props: { html: "" }, rows: { points: [] }, field: "/rows" }, { props: {}, field: "/props/html" }] },
};

const CATALOG: Catalog = [chart, table, timeline, frame];

/** The pointers of the problems of a result, or an empty list for a valid record. */
const pointers = (result: { tag: "ok" } | { tag: "err"; error: readonly CatalogProblem[] }): string[] => (result.tag === "err" ? result.error.map((p) => p.pointer) : []);

const withField = (record: ComponentRecord, key: string, value: unknown): unknown => ({ ...record, [key]: value });

group("checkRecord and checkCatalog", () => {
  it("accepts each sample record and the sample catalog", () => {
    for (const record of CATALOG) expect(checkRecord(record)).toEqual({ tag: "ok", value: record });
    expect(checkCatalog(CATALOG).tag).toBe("ok");
  });

  it("accepts a record that is a value of JSON.parse", () => {
    expect(checkRecord(JSON.parse(JSON.stringify(chart))).tag).toBe("ok");
  });

  it("refuses a function anywhere, with its pointer", () => {
    expect(pointers(checkRecord({ ...chart, preview: { props: { title: "x", format: () => "y" }, rows: points(2) } }))).toEqual(["/preview/props/format"]);
    expect(pointers(checkRecord({ ...chart, icon: ["M0 0", (): string => "M1 1"] }))).toEqual(["/icon/1"]);
    expect(pointers(checkRecord(() => chart))).toEqual([""]);
  });

  it("refuses other values that JSON cannot hold", () => {
    const cyclic: Record<string, unknown> = { title: "x" };
    cyclic["self"] = cyclic;
    expect(pointers(checkRecord({ ...chart, preview: { props: cyclic, rows: points(2) } }))).toEqual(["/preview/props/self"]);
    expect(pointers(checkRecord({ ...chart, order: Number.NaN }))).toEqual(["/order"]);
    expect(pointers(checkRecord({ ...chart, order: 1n }))).toEqual(["/order"]);
    expect(pointers(checkRecord({ ...chart, preview: { props: { at: new Date(0) }, rows: points(2) } }))).toEqual(["/preview/props/at"]);
    const getter = { ...chart };
    Object.defineProperty(getter, "hint", { get: () => "x", enumerable: true });
    expect(pointers(checkRecord(getter))).toEqual(["/hint"]);
  });

  it("refuses an href outside /shared/", () => {
    for (const href of ["https://example.com/x.js", "/other/x.js", "/shared/../secret.js", "/shared/./x.js", "/shared//x.js", "/shared/x.js?y=1", "//shared/x.js", "/shared/"]) {
      expect(pointers(checkRecord({ ...chart, module: { href, export: "mount" } })), href).toEqual(["/module/href"]);
    }
    expect(pointers(checkRecord({ ...chart, majors: [{ major: 1, module: { href: "/x.js", export: "mount" }, props: true }] }))).toEqual(["/majors/0/module/href"]);
    expect(pointers(checkRecord({ ...chart, module: { href: "/shared/x.js", export: "not a name" } }))).toEqual(["/module/export"]);
  });

  it("refuses a shape that is not in the registry, and a shape two times", () => {
    expect(pointers(checkRecord({ ...chart, accepts: [{ shape: "pie" }] }))).toEqual(["/accepts/0/shape"]);
    expect(pointers(checkRecord({ ...table, accepts: [{ shape: "table" }, { shape: "table" }] }))).toEqual(["/accepts/1/shape"]);
    expect(pointers(checkRecord({ ...chart, accepts: [{ shape: "time-series", min: 3, max: 2 }] }))).toEqual(["/accepts/0/max"]);
  });

  it("refuses two records with one id", () => {
    expect(pointers(checkCatalog([chart, table, { ...timeline, id: "table" }]))).toEqual(["/2/id"]);
    expect(pointers(checkCatalog({}))).toEqual([""]);
  });

  it("refuses a bad version", () => {
    for (const version of ["1.0", "v1.0.0", "01.0.0", "1.0.0-", 1]) expect(pointers(checkRecord(withField(chart, "version", version))), String(version)).toEqual(["/version"]);
    expect(checkRecord({ ...chart, version: "2.0.0-rc.1+build.5" }).tag).toBe("ok");
  });

  it("refuses a props schema that is not a valid JSON Schema of draft 2020-12", () => {
    expect(pointers(checkRecord({ ...chart, props: { type: 7 } }))).toEqual(["/props/type"]);
    expect(pointers(checkRecord({ ...chart, props: { type: "object", properties: { slots: { minimum: "one" } } } }))).toEqual(["/props/properties/slots/minimum"]);
    expect(pointers(checkRecord({ ...chart, props: { $schema: "http://json-schema.org/draft-07/schema#" } }))).toEqual(["/props/$schema"]);
    expect(pointers(checkRecord({ ...chart, actions: [{ event: "pick", payload: { type: "nothing" }, says: "x" }] }))).toEqual(["/actions/0/payload/type"]);
  });

  it("refuses the field static and other fields that version 1 does not have", () => {
    const result = checkRecord(withField(chart, "static", { href: "/shared/x.js", export: "svg" }));
    expect(result.tag === "err" && result.error).toEqual([{ pointer: "/static", words: "the field static is not in version 1 of the record" }]);
    expect(pointers(checkRecord(withField(chart, "colour", "red")))).toEqual(["/colour"]);
  });

  it("refuses a preview that does not validate", () => {
    expect(pointers(checkRecord({ ...chart, preview: { props: {}, rows: points(2) } }))).toEqual(["/preview/props/title"]);
    expect(pointers(checkRecord({ ...chart, preview: { props: { title: "x" }, rows: points(1) } }))).toEqual(["/preview/rows/points"]);
  });

  it("refuses the other bad fields, each at its pointer", () => {
    const cases: readonly [string, unknown, string][] = [
      ["kind", "pie", "/kind"],
      ["places", ["reply", "Page"], "/places/1"],
      ["places", ["reply", "reply"], "/places"],
      ["title", " ", "/title"],
      ["icon", ["L1 1"], "/icon/0"],
      ["layer", "Chart Layer", "/layer"],
      ["fits", [{ words: ["Trend"], weight: 1 }], "/fits/0/words/0"],
      ["fits", [{ words: ["trend"], weight: 0 }], "/fits/0/weight"],
      ["actions", [{ event: "pick", payload: true, says: "a" }, { event: "pick", payload: true, says: "b" }], "/actions/1/event"],
      ["majors", [{ major: 2, module: chart.module, props: true }], "/majors/0/major"],
      ["migrations", [{ from: 0, steps: [{ op: "copy", from: "/a", path: "/b" }] }], "/migrations/0/steps/0"],
      ["migrations", [{ from: 0, steps: [{ op: "remove", path: "title" }] }], "/migrations/0/steps/0/path"],
      ["migrations", [{ from: 0, steps: [{ op: "add", path: "/__proto__/x", value: 1 }] }], "/migrations/0/steps/0/path"],
      ["tests", { fit: [], misfit: [{ field: "props/x" }] }, "/tests/misfit/0/field"],
    ];
    for (const [key, value, pointer] of cases) expect(pointers(checkRecord(withField(chart, key, value))), `${key}: ${JSON.stringify(value)}`).toEqual([pointer]);
    expect(pointers(checkRecord({ ...table, reply: { field: "table", step: "show" }, places: ["page"] }))).toEqual(["/reply"]);
    expect(pointers(checkRecord({ ...table, places: [] }))).toEqual(["/places"]);
  });

  it("gives each problem of a record, not only the first", () => {
    expect(pointers(checkRecord({ ...chart, kind: "pie", order: "first", module: { href: "/x.js", export: "mount" } }))).toEqual(["/kind", "/order", "/module/href"]);
  });

  it("checks a record against a given registry of shapes", () => {
    expect(pointers(checkRecord(chart, []))).toEqual(["/accepts/0/shape"]);
  });
});

group("list", () => {
  it("gives the records in catalog order: the field order, then the id", () => {
    expect(list(CATALOG).map((r) => r.id)).toEqual(["timeline", "table", "chart.time-series", "frame"]);
    const tied = [{ ...table, id: "b", order: 5 }, { ...table, id: "a", order: 5 }, { ...table, id: "c", order: 1 }];
    expect(list(tied).map((r) => r.id)).toEqual(["c", "a", "b"]);
  });

  it("filters by place, kind and shape", () => {
    expect(list(CATALOG, { place: "page" }).map((r) => r.id)).toEqual(["table", "chart.time-series"]);
    expect(list(CATALOG, { kind: "sequence" }).map((r) => r.id)).toEqual(["timeline"]);
    expect(list(CATALOG, { shape: "time-series" }).map((r) => r.id)).toEqual(["chart.time-series"]);
    expect(list(CATALOG, { place: "reply", shape: "table" }).map((r) => r.id)).toEqual(["table"]);
    expect(list(CATALOG, { place: "nowhere" })).toEqual([]);
  });

  it("does not change the catalog", () => {
    const copy = [...CATALOG];
    list(CATALOG);
    expect(CATALOG).toEqual(copy);
  });
});

group("describe", () => {
  it("gives the record, its props schema, its module address and its preview", () => {
    expect(describe(CATALOG, "timeline")).toEqual({ record: timeline, props: timeline.props, module: timeline.module, preview: timeline.preview });
    expect(describe(CATALOG, "missing")).toBeUndefined();
  });
});

group("rank", () => {
  it("adds the weight of each matching fit list", () => {
    const ranked = rank(CATALOG, { words: ["What", "is", "the", "COST", "trend"] });
    expect(ranked[0]).toEqual({ id: "chart.time-series", score: 2, reasons: ['the word "trend" matches a fit list (+2)'] });
    expect(ranked[1]).toEqual({ id: "table", score: 1, reasons: ['the word "cost" matches a fit list (+1)'] });
    expect(ranked.slice(2).map((r) => [r.id, r.score])).toEqual([
      ["timeline", 0],
      ["frame", 0],
    ]);
    expect(rank(CATALOG, { words: ["total", "cost"] })[0]).toMatchObject({ id: "chart.time-series", score: 3 });
  });

  it("keeps the catalog order for equal scores", () => {
    expect(rank(CATALOG).map((r) => r.id)).toEqual(["timeline", "table", "chart.time-series", "frame"]);
    expect(rank(CATALOG, { words: ["number"] }).map((r) => r.id)).toEqual(["table", "chart.time-series", "timeline", "frame"]);
  });

  it("keeps only the records whose shape the rows fit, within the counts", () => {
    expect(rank(CATALOG, { rows: points(8), words: ["plan"] })).toEqual([{ id: "chart.time-series", score: SHAPE_SCORE, reasons: [`the rows fit the shape time-series (+${SHAPE_SCORE})`] }]);
    expect(rank(CATALOG, { rows: points(1) })).toEqual([]);
    expect(rank(CATALOG, { rows: { items: [{ title: "a" }] } }).map((r) => r.id)).toEqual(["timeline"]);
    expect(rank(CATALOG, { rows: { items: Array.from({ length: 51 }, () => ({ title: "a" })) } })).toEqual([]);
  });

  it("takes the shapes of the data in the place of the rows", () => {
    expect(rank(CATALOG, { shapes: ["table", "sequence"], words: ["compare"] }).map((r) => [r.id, r.score])).toEqual([
      ["table", 2],
      ["timeline", 1],
    ]);
  });

  it("filters by place", () => {
    expect(rank(CATALOG, { place: "ask" }).map((r) => r.id)).toEqual(["timeline"]);
  });

  const words = ["plan", "cost", "trend", "table", "demo", "total", "other"];
  const catalogArb: fc.Arbitrary<ComponentRecord[]> = fc
    .uniqueArray(
      fc.record({
        id: fc.stringMatching(/^[a-z]{1,4}$/),
        order: fc.integer({ min: 0, max: 3 }),
        fits: fc.array(fc.record({ words: fc.subarray(words, { minLength: 1 }), weight: fc.integer({ min: 1, max: 4 }) }), { maxLength: 3 }),
      }),
      { selector: (r) => r.id, maxLength: 12 },
    )
    .map((items) => items.map((item) => ({ ...table, ...item })));

  it("gives a permutation of the candidates, by score descending, then order and id (property)", async () => {
    await fc.assert(
      fc.property(catalogArb, fc.subarray(words), (catalog, query) => {
        const ranked = rank(catalog, { words: query });
        expect([...ranked.map((r) => r.id)].sort()).toEqual(catalog.map((r) => r.id).sort());
        const byId = new Map(catalog.map((r) => [r.id, r]));
        for (let i = 1; i < ranked.length; i++) {
          const a = ranked[i - 1]!;
          const b = ranked[i]!;
          expect(a.score).toBeGreaterThanOrEqual(b.score);
          if (a.score === b.score) {
            const ra = byId.get(a.id)!;
            const rb = byId.get(b.id)!;
            expect(ra.order < rb.order || (ra.order === rb.order && ra.id < rb.id)).toBe(true);
          }
        }
        for (const r of ranked) expect(r.score).toBe(byId.get(r.id)!.fits.filter((f) => f.words.some((w) => query.includes(w))).reduce((sum, f) => sum + f.weight, 0));
      }),
    );
  });

  it("loses no record that accepts a shape of the data, and adds no other record (property)", async () => {
    const ids = ["time-series", "categories", "table", "lanes"];
    const accepts = fc.subarray(ids).map((shapes) => shapes.map((shape) => ({ shape })));
    const shaped = fc.tuple(catalogArb, fc.array(accepts, { minLength: 12, maxLength: 12 })).map(([catalog, given]) => catalog.map((record, i): ComponentRecord => ({ ...record, accepts: given[i]! })));
    await fc.assert(
      fc.property(shaped, fc.subarray(ids), fc.subarray(words), (catalog, shapes, query) => {
        const ranked = rank(catalog, { shapes, words: query }).map((r) => r.id);
        const fit = catalog.filter((r) => r.accepts.some((a) => shapes.includes(a.shape))).map((r) => r.id);
        expect([...ranked].sort()).toEqual(fit.sort());
        expect(rank([...catalog].reverse(), { shapes, words: query }).map((r) => r.id)).toEqual(ranked);
      }),
    );
  });

  it("gives the same result for equal input, in each order of the catalog (property)", async () => {
    await fc.assert(
      fc.property(catalogArb, fc.subarray(words), fc.func(fc.integer()), (catalog, query, key) => {
        const shuffled = [...catalog].sort((a, b) => key(a.id) - key(b.id));
        expect(rank(shuffled, { words: query })).toEqual(rank(catalog, { words: query }));
        expect(rank(catalog, { words: query })).toEqual(rank(catalog, { words: query }));
      }),
    );
  });
});

group("validate", () => {
  it("accepts a valid input", () => {
    expect(validate(CATALOG, "chart.time-series", { title: "Cost", slots: 2 }, points(4))).toEqual([]);
    expect(validate(CATALOG, "frame", { html: "x" })).toEqual([]);
  });

  it("names the bad field of the props by JSON Pointer", () => {
    expect(validate(CATALOG, "chart.time-series", { title: "Cost", slots: 9, band: "wide", extra: 1 }, points(2)).map((p) => p.pointer).sort()).toEqual(["/props/band", "/props/extra", "/props/slots"]);
    expect(validate(CATALOG, "chart.time-series", { slots: 2 }, points(2))).toEqual([{ pointer: "/props/title", words: expect.stringContaining("required") as unknown as string }]);
  });

  it("names the bad field of the rows by JSON Pointer", () => {
    const [bad] = validate(CATALOG, "chart.time-series", { title: "x" }, { points: [{ time: 0, value: 1 }, { time: "soon", value: 2 }] });
    expect(bad).toEqual({ pointer: "/rows/points/1/time", words: "shape time-series: $.points[1].time: expected ISO 8601 time or number of milliseconds, found string" });
    expect(validate(CATALOG, "chart.time-series", { title: "x" }, points(1))).toEqual([{ pointer: "/rows/points", words: "shape time-series: expected at least 2 rows, found 1" }]);
    expect(validate(CATALOG, "timeline", {}, { items: Array.from({ length: 51 }, () => ({ title: "a" })) })).toEqual([{ pointer: "/rows/items", words: "shape sequence: expected 1 to 50 rows, found 51" }]);
    expect(validate(CATALOG, "chart.time-series", { title: "x" }, "rows").map((p) => p.pointer)).toEqual(["/rows"]);
  });

  it("refuses rows for a component with no data, and an unknown id", () => {
    expect(validate(CATALOG, "frame", { html: "x" }, { points: [] }).map((p) => p.pointer)).toEqual(["/rows"]);
    expect(validate(CATALOG, "pie", {}, {})).toEqual([{ pointer: "", words: "expected the id of a component of the catalog, found pie" }]);
  });

  it("accepts rows that fit one of many accepted shapes", () => {
    const multi: ComponentRecord = { ...table, id: "multi", accepts: [{ shape: "categories" }, { shape: "table" }] };
    expect(validate([multi], "multi", {}, { rows: [{ a: 1 }] })).toEqual([]);
    expect(validate([multi], "multi", {}, { items: [{ name: "a", value: 1 }] })).toEqual([]);
    expect(validate([multi], "multi", {}, { items: [{ name: "a" }] }).map((p) => p.pointer)).toEqual(["/rows/items/0/value", "/rows/rows"]);
  });

  it("holds the limits of a reply format as JSON Schema: minimum, maximum, enum and required", () => {
    // The reply format "color slots 1 to 4" as JSON Schema. The props schema of the chart holds the same limit.
    const at = (props: unknown): string[] => validate(CATALOG, "chart.time-series", props, points(2)).map((p) => p.pointer);
    expect([1, 2, 3, 4].map((slots) => at({ title: "x", slots }))).toEqual([[], [], [], []]);
    expect([0, 5, 2.5, "2"].map((slots) => at({ title: "x", slots }))).toEqual([["/props/slots"], ["/props/slots"], ["/props/slots"], ["/props/slots"]]);
    expect(at({ title: "x", band: "interval" })).toEqual([]);
    expect(at({ title: "x", band: "solid" })).toEqual(["/props/band"]);
    expect(at({ unit: "USD" })).toEqual(["/props/title"]);
  });
});

group("the generic test of each record", () => {
  for (const record of CATALOG) {
    it(`${record.id}: each fit fixture validates, and each misfit fixture names its field`, () => {
      for (const fixture of record.tests.fit) expect(validate(CATALOG, record.id, fixture.props, fixture.rows)).toEqual([]);
      for (const misfit of record.tests.misfit) expect(validate(CATALOG, record.id, misfit.props, misfit.rows).map((p) => p.pointer)).toContain(misfit.field);
      expect(checkRecordTests(record)).toEqual([]);
    });
  }

  it("checkRecordTests names a fixture that does not hold", () => {
    const broken: ComponentRecord = {
      ...timeline,
      tests: { fit: [{ props: {}, rows: { items: [] } }], misfit: [{ props: {}, rows: { items: [{ title: "fine" }] }, field: "/rows/items/0/title" }] },
    };
    expect(checkRecordTests(broken).map((p) => p.pointer)).toEqual(["/tests/fit/0", "/tests/misfit/0"]);
  });
});

group("resolveMajor: the rule of an older major", () => {
  it("serves the current major with the module of the record", () => {
    for (const ref of ["chart.time-series", "chart.time-series@2"]) {
      expect(resolveMajor(CATALOG, ref, { title: "x" })).toEqual({ tag: "ok", value: { record: chart, major: 2, via: "current", module: chart.module, schema: chart.props, props: { title: "x" } } });
    }
  });

  it("serves a kept older major with its own module and props schema", () => {
    const result = resolveMajor(CATALOG, "chart.time-series@1", { name: "x" });
    expect(result).toEqual({ tag: "ok", value: { record: chart, major: 1, via: "kept", module: chart.majors![0]!.module, schema: chart.majors![0]!.props, props: { name: "x" } } });
  });

  it("migrates the props of an older major with no kept module, as data", () => {
    const props = { name: "Cost", legacy: true, unit: "USD" };
    const result = resolveMajor(CATALOG, "chart.time-series@0", props);
    expect(result).toEqual({ tag: "ok", value: { record: chart, major: 0, via: "migrated", module: chart.module, schema: chart.props, props: { title: "Cost", unit: "USD", band: "none" } } });
    // The migration changes a copy, and the migrated props pass the schema of the current major.
    expect(props).toEqual({ name: "Cost", legacy: true, unit: "USD" });
    if (result.tag === "ok") expect(validate(CATALOG, chart.id, result.value.props, points(2))).toEqual([]);
    // A step on an absent path does nothing.
    expect(resolveMajor(CATALOG, "chart.time-series@0", { title: "Kept" })).toMatchObject({ tag: "ok", value: { props: { title: "Kept", band: "none" } } });
  });

  it("refuses a major with no kept module and no migration, a major in the future and a bad reference", () => {
    expect(pointers(resolveMajor(CATALOG, "timeline@0", {}))).toEqual([""]);
    expect(resolveMajor(CATALOG, "timeline@0", {})).toEqual({ tag: "err", error: [{ pointer: "", words: "the catalog keeps no module and no migration for major 0 of timeline" }] });
    expect(resolveMajor(CATALOG, "timeline@3", {}).tag).toBe("err");
    expect(resolveMajor(CATALOG, "timeline@01", {}).tag).toBe("err");
    expect(resolveMajor(CATALOG, "pie@1", {}).tag).toBe("err");
  });
});
