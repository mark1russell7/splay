import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { createRegistry, dispatch, inferType } from "../index.js";
import { SHAPES, checkShape, checkShapeDefinition, shapeById, shapeErrorText, shapeType, shaped, viewersOf, type Shape } from "../shapes.js";

const shape = (id: string): Shape => {
  const found = shapeById(id);
  if (found === undefined) throw new Error(`no shape ${id}`);
  return found;
};

const SAMPLES: Readonly<Record<string, unknown>> = {
  "time-series": { points: [{ time: "2026-12-01T00:00:00Z", value: 3, series: "a" }, { time: 1764633600000, value: 4 }] },
  categories: { items: [{ name: "apples", value: 3 }] },
  distribution: { values: [{ value: 1 }, { value: 2.5 }] },
  graph: { nodes: [{ id: "a" }, { id: 2, label: "two" }], edges: [{ source: "a", target: 2, weight: 1 }] },
  tree: { nodes: [{ id: "root" }, { id: "kid", parent: "root", value: 2 }] },
  table: { rows: [{ any: 1 }, { other: "x" }] },
  lanes: { spans: [{ lane: "build", start: "2026-12-01", end: "2026-12-02T00:00:00Z" }] },
  flow: { links: [{ source: "a", target: "b", amount: 0 }] },
  matrix: { cells: [{ row: "r", column: "c", value: -1 }] },
  places: { places: [{ point: { lat: 40.7, lon: -74 }, value: 1 }, { point: { lat: -90, lon: 180 }, label: "pole" }] },
};

const errorOf = (id: string, data: unknown) => {
  const result = checkShape(shape(id), data);
  if (result.tag === "ok") throw new Error(`expected an error for ${JSON.stringify(data)}`);
  return result.error;
};

describe("SHAPES", () => {
  it("has unique ids, and each shape passes its definition check", () => {
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
    for (const s of SHAPES) expect(checkShapeDefinition(s), s.id).toEqual({ tag: "ok", value: s });
  });

  it("has a sample that passes the check for each shape", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(SHAPES.map((s) => s.id).sort());
    for (const s of SHAPES) expect(checkShape(s, SAMPLES[s.id]).tag, s.id).toBe("ok");
  });
});

describe("checkShape", () => {
  it("reads each time as milliseconds and drops an absent optional field", () => {
    const result = checkShape(shape("time-series"), { points: [{ time: "2026-12-01T01:00:00+01:00", value: 1, series: null }] });
    expect(result).toEqual({ tag: "ok", value: { points: [{ time: Date.UTC(2026, 11, 1), value: 1 }] } });
  });

  it("keeps the extra fields of a row", () => {
    const result = checkShape(shape("categories"), { items: [{ name: "a", value: 1, color: "red" }] });
    expect(result).toEqual({ tag: "ok", value: { items: [{ name: "a", value: 1, color: "red" }] } });
  });

  it("names the path of the first bad field", () => {
    const error = errorOf("time-series", { points: [{ time: 0, value: 1 }, { time: 0, value: "2" }] });
    expect(error).toEqual({ path: ["points", 1, "value"], expected: "number", found: "string" });
    expect(shapeErrorText(error)).toBe("$.points[1].value: expected number, found string");
  });

  it("refuses data that is not a record, a part that is not an array and a row that is not a record", () => {
    expect(errorOf("categories", [])).toEqual({ path: [], expected: "record", found: "array" });
    expect(errorOf("categories", {})).toEqual({ path: ["items"], expected: "array of rows", found: "undefined" });
    expect(errorOf("categories", { items: [7] })).toEqual({ path: ["items", 0], expected: "record", found: "number" });
  });

  it("refuses a missing required field, a time with no zone and an empty text", () => {
    expect(errorOf("categories", { items: [{ name: "a" }] }).path).toEqual(["items", 0, "value"]);
    expect(errorOf("lanes", { spans: [{ lane: "a", start: "2026-12-01T10:00", end: 0 }] }).path).toEqual(["spans", 0, "start"]);
    expect(errorOf("categories", { items: [{ name: "  ", value: 1 }] }).path).toEqual(["items", 0, "name"]);
  });

  it("checks min and atLeast", () => {
    expect(errorOf("flow", { links: [{ source: "a", target: "b", amount: -1 }] })).toMatchObject({ path: ["links", 0, "amount"], expected: "number of at least 0" });
    expect(errorOf("lanes", { spans: [{ lane: "a", start: 10, end: 9 }] })).toMatchObject({ path: ["spans", 0, "end"], expected: "value not smaller than start" });
    expect(checkShape(shape("lanes"), { spans: [{ lane: "a", start: 10, end: 10 }] }).tag).toBe("ok");
  });

  it("checks the range of a point", () => {
    expect(errorOf("places", { places: [{ point: { lat: 91, lon: 0 } }] }).path).toEqual(["places", 0, "point"]);
    expect(errorOf("places", { places: [{ point: { lat: 0, lon: -180.5 } }] }).path).toEqual(["places", 0, "point"]);
    expect(errorOf("places", { places: [{ point: [0, 0] }] }).found).toBe("array");
  });

  it("refuses a duplicate id, and a number id differs from a text id", () => {
    expect(errorOf("graph", { nodes: [{ id: "a" }, { id: "a" }], edges: [] })).toMatchObject({ path: ["nodes", 1, "id"], expected: "unique id" });
    expect(checkShape(shape("graph"), { nodes: [{ id: "1" }, { id: 1 }], edges: [{ source: 1, target: "1" }] }).tag).toBe("ok");
    expect(errorOf("graph", { nodes: [{ id: 1 }], edges: [{ source: "1", target: 1 }] }).path).toEqual(["edges", 0, "source"]);
  });

  it("refuses a ref to a missing row and a cycle of parents", () => {
    expect(errorOf("graph", { nodes: [{ id: "a" }], edges: [{ source: "a", target: "b" }] })).toMatchObject({ path: ["edges", 0, "target"], expected: "id of a row of nodes" });
    expect(errorOf("tree", { nodes: [{ id: "a", parent: "a" }] }).path).toEqual(["nodes", 0, "parent"]);
    expect(errorOf("tree", { nodes: [{ id: "r" }, { id: "b", parent: "c" }, { id: "c", parent: "b" }] }).path).toEqual(["nodes", 1, "parent"]);
  });

  it("accepts the absence of an optional part", () => {
    const withOptional: Shape = { ...shape("graph"), parts: shape("graph").parts.map((p) => (p.name === "edges" ? { ...p, optional: true } : p)) };
    expect(checkShape(withOptional, { nodes: [{ id: 1 }] })).toEqual({ tag: "ok", value: { nodes: [{ id: 1 }] } });
  });
});

describe("checkShape properties", () => {
  const point = fc.record({ time: fc.integer({ min: 0, max: 4e12 }), value: fc.double({ noNaN: true, noDefaultInfinity: true }), series: fc.option(fc.constantFrom("a", "b"), { nil: undefined }) });

  it("passes each time series of finite values, and keeps each row", () => {
    fc.assert(
      fc.property(fc.array(point, { maxLength: 30 }), (points) => {
        const result = checkShape(shape("time-series"), { points });
        return result.tag === "ok" && result.value["points"]!.length === points.length;
      }),
    );
  });

  it("names the row and the field of one bad value", () => {
    fc.assert(
      fc.property(fc.array(point, { minLength: 1, maxLength: 30 }), fc.nat(), fc.constantFrom("x", null, Number.NaN, {}, true), (points, at, bad) => {
        const i = at % points.length;
        const rows = points.map((p, j) => (j === i ? { ...p, value: bad } : p));
        const result = checkShape(shape("time-series"), { points: rows });
        return result.tag === "err" && result.error.path.join("/") === `points/${i}/value`;
      }),
    );
  });

  it("passes each tree whose parents come earlier, and refuses it with one cycle", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 2, maxLength: 40 }), (draws) => {
        const nodes = draws.map((d, i) => (i === 0 ? { id: 0 } : { id: i, parent: d % i }));
        if (checkShape(shape("tree"), { nodes }).tag !== "ok") return false;
        const last = nodes.length - 1;
        const cyclic = nodes.map((n, i) => (i === 0 ? { id: 0, parent: last } : n));
        const result = checkShape(shape("tree"), { nodes: cyclic });
        return result.tag === "err" && result.error.path[2] === "parent";
      }),
    );
  });
});

describe("checkShapeDefinition", () => {
  const base = { id: "pairs", title: "Pairs", description: "Two values.", parts: [{ name: "rows", description: "A row.", fields: [{ name: "a", kind: "number", role: "measure", description: "A." }] }] };
  const withField = (more: object) => ({ ...base, parts: [{ ...base.parts[0], fields: [...base.parts[0]!.fields, { name: "b", kind: "number", role: "measure", description: "B.", ...more }] }] });

  it("accepts a good shape", () => {
    expect(checkShapeDefinition(base).tag).toBe("ok");
    expect(checkShapeDefinition(withField({ atLeast: "a", min: 0 })).tag).toBe("ok");
  });

  it("names the bad field of a bad shape", () => {
    const cases: [unknown, readonly (string | number)[]][] = [
      [null, []],
      [{ ...base, id: "Bad Id" }, ["id"]],
      [{ ...base, title: "" }, ["title"]],
      [{ ...base, parts: [] }, ["parts"]],
      [{ ...base, parts: [base.parts[0], base.parts[0]] }, ["parts", 1, "name"]],
      [withField({ name: "a" }), ["parts", 0, "fields", 1, "name"]],
      [withField({ kind: "date" }), ["parts", 0, "fields", 1, "kind"]],
      [withField({ role: "size" }), ["parts", 0, "fields", 1, "role"]],
      [withField({ kind: "text", min: 0 }), ["parts", 0, "fields", 1, "min"]],
      [withField({ atLeast: "c" }), ["parts", 0, "fields", 1, "atLeast"]],
      [withField({ kind: "text", atLeast: "a" }), ["parts", 0, "fields", 1, "atLeast"]],
      [withField({ role: "id" }), ["parts", 0, "fields", 1, "role"]],
      [withField({ kind: "key", refers: { part: "rows" } }), ["parts", 0, "fields", 1, "refers", "part"]],
      [withField({ refers: { part: "nowhere" } }), ["parts", 0, "fields", 1, "refers", "part"]],
    ];
    for (const [input, path] of cases) {
      const result = checkShapeDefinition(input);
      expect(result.tag === "err" ? result.error.path : "ok", JSON.stringify(input)).toEqual(path);
    }
  });
});

describe("dispatch of shaped data", () => {
  it("gives shaped data to the viewer of its shape type", () => {
    const registry = createRegistry<string>();
    registry.register(shapeType("categories"), (ctx) => `bars:${(ctx.data as { items: unknown[] }).items.length}`);
    const data = shaped("categories", { items: [{ name: "a", value: 1 }] });
    expect(inferType(data)).toBe("shape:categories");
    expect(dispatch(data, { width: 10, height: 10 }, "root", { registry })).toBe("bars:1");
  });
});

describe("viewersOf", () => {
  const viewers = [
    { id: "table", title: "Table", accepts: ["*"] },
    { id: "bars", title: "Bars", accepts: ["categories", "distribution"] },
    { id: "line", title: "Line", accepts: ["time-series"] },
  ];

  it("gives the viewers that name the shape first, then the viewers of each shape", () => {
    expect(viewersOf(viewers, "categories").map((v) => v.id)).toEqual(["bars", "table"]);
    expect(viewersOf(viewers, "graph").map((v) => v.id)).toEqual(["table"]);
    expect(viewersOf([], "graph")).toEqual([]);
  });
});
