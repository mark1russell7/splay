import { readFileSync } from "node:fs";
import { schemaChecker } from "@mark1russell7/optional/schema";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bindRows, checkBinding, proposeBindings, type Binding, type PartMap } from "../bind.js";
import { rank, validate, type ComponentRecord } from "../catalog.js";
import { SHAPES, checkShape, checkShapeDefinition, shapeById, shapeErrorText, shapeTables, type JsonSchema, type Shape, type ShapeTable } from "../shapes.js";
import { DOCUMENT_FIXTURES, keysOf, withValue } from "./document-fixtures.js";

const IDS = ["board", "room", "geo-map", "page"];

const shape = (id: string): Shape => {
  const found = shapeById(id);
  if (found === undefined) throw new Error(`no shape ${id}`);
  return found;
};

/** Each misfit of a shape: the path of its bad field, the bad value and the document. */
const misfitsOf = (id: string): { path: string; value: unknown; data: unknown }[] =>
  DOCUMENT_FIXTURES[id]!.misfit.flatMap(({ of, bad }) => Object.entries(bad).flatMap(([path, values]) => values.map((value) => ({ path, value, data: withValue(of, keysOf(path), value) }))));

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const RULES = new Set(["type", "enum", "const", "minLength", "pattern", "minimum", "maximum", "exclusiveMinimum", "minItems", "maxItems", "required", "anyOf"]);
const SCHEMA_MAPS = new Set(["properties", "$defs"]);
const SCHEMA_LISTS = new Set(["allOf", "prefixItems"]);
const SCHEMAS = new Set(["items", "then", "else", "propertyNames"]);
/** The keywords that refuse no value: the condition of a rule, a link, and the texts for a person. */
const NO_RULE = new Set(["$schema", "$ref", "description", "if"]);

/** This function gives the pointer of each rule of a schema. The rule `required` gives one pointer for each field. A rule that the walk does not know throws. */
function rulesOf(schema: unknown, at = ""): string[] {
  if (schema === false) return [at];
  if (!isObject(schema)) throw new Error(`no schema at ${at}`);
  return Object.entries(schema).flatMap(([key, value]): string[] => {
    const here = `${at}/${key}`;
    if (key === "required") return (value as string[]).map((name) => `${here}/${name}`);
    if (RULES.has(key)) return [here];
    if (SCHEMAS.has(key)) return rulesOf(value, here);
    if (SCHEMA_MAPS.has(key)) return Object.entries(value as object).flatMap(([name, item]) => rulesOf(item, `${here}/${name}`));
    if (SCHEMA_LISTS.has(key)) return (value as unknown[]).flatMap((item, i) => rulesOf(item, `${here}/${i}`));
    if (NO_RULE.has(key)) return [];
    throw new Error(`the test does not know the keyword ${here}`);
  });
}

/** This function gives the pointer of a rule in its own schema: a pointer through a `$ref` starts again at the target. */
function ownPointer(schema: JsonSchema, pointer: string): string {
  let at: unknown = schema;
  let own = "";
  for (const key of pointer.split("/").slice(1)) {
    at = (at as Record<string, unknown>)[key];
    own += `/${key}`;
    if (key !== "$ref") continue;
    own = (at as string).slice(1);
    at = own.split("/").slice(1).reduce<unknown>((node, step) => (node as Record<string, unknown>)[step], schema);
  }
  return own;
}

describe("the shapes of documents", () => {
  it("are in the registry one time, with a JSON Schema and fixtures", () => {
    expect(SHAPES.filter((s) => s.schema !== undefined).map((s) => s.id)).toEqual(IDS);
    expect(Object.keys(DOCUMENT_FIXTURES)).toEqual(IDS);
  });

  it("are plain data: a copy through JSON has the same check", () => {
    for (const id of IDS) {
      const copy = JSON.parse(JSON.stringify(shape(id))) as Shape;
      expect(copy).toEqual(shape(id));
      expect(checkShapeDefinition(copy).tag).toBe("ok");
      expect(checkShape(copy, misfitsOf(id)[0]!.data).tag).toBe("err");
    }
  });

  it("import no package that draws a document", () => {
    for (const file of ["document-shapes.ts", "shape-tables.ts", "shapes.ts"]) {
      const imports = [...readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(/from "([^".][^"]*)"/g)].map((m) => m[1]!);
      for (const name of imports) expect(name, file).toMatch(/^@mark1russell7\/optional(\/|$)/);
    }
  });
});

describe.each(IDS)("the shape %s", (id) => {
  it("accepts each fit, and keeps each value of its parts", () => {
    for (const fit of DOCUMENT_FIXTURES[id]!.fit) {
      const result = checkShape(shape(id), fit);
      expect(result.tag === "err" ? shapeErrorText(result.error) : "ok").toBe("ok");
      if (result.tag === "ok") expect(fit).toMatchObject(result.value);
      const checker = schemaChecker(shape(id).schema);
      expect(checker.tag === "ok" && checker.value(fit).tag).toBe("ok");
    }
  });

  it("refuses each misfit, and names its field", () => {
    for (const { path, value, data } of misfitsOf(id)) {
      const result = checkShape(shape(id), data);
      expect(result.tag === "err" ? result.error.path.join("/") : "ok", `${path} = ${JSON.stringify(value)}`).toBe(path);
    }
  });

  it("has a misfit for each rule of its JSON Schema", () => {
    const schema = shape(id).schema!;
    const checker = schemaChecker(schema);
    if (checker.tag === "err") throw new Error("the schema has a problem");
    const hit = new Set<string>();
    for (const { data } of misfitsOf(id)) {
      const result = checker.value(data);
      if (result.tag === "ok") continue;
      for (const error of result.error) {
        const own = ownPointer(schema, error.schemaPointer);
        hit.add(error.keyword === "required" ? `${own.replace(/\/required.*$/, "/required")}/${String(error.path.at(-1))}` : own);
      }
    }
    const rules = rulesOf(schema);
    expect(rules.length).toBeGreaterThan(5);
    expect(rules.filter((rule) => !hit.has(rule))).toEqual([]);
  });

  it("does not throw for a random JSON value in the place of a value", async () => {
    const paths = Object.keys(DOCUMENT_FIXTURES[id]!.misfit[0]!.bad);
    await fc.assert(
      fc.property(fc.constantFrom(...paths), fc.jsonValue(), (path, value) => {
        const result = checkShape(shape(id), withValue(DOCUMENT_FIXTURES[id]!.misfit[0]!.of, keysOf(path), value));
        if (result.tag === "ok") shapeTables(shape(id), result.value);
        return true;
      }),
    );
  });
});

describe("the JSON Schema of a shape", () => {
  const custom = (schema: unknown): Shape => ({
    id: "codes",
    title: "Codes",
    description: "Codes.",
    parts: [{ name: "rows", description: "A row.", fields: [{ name: "code", kind: "json", role: "content", description: "The code." }, { name: "at", kind: "time", role: "time", optional: true, description: "The time." }] }],
    schema: schema as JsonSchema,
  });

  it("reads the rows after the read of the fields: a time is a number, and an absent field is gone", () => {
    const strict = custom({ properties: { rows: { items: { properties: { at: { type: "number" }, code: { type: "array" } } } } } });
    expect(checkShape(strict, { rows: [{ code: [], at: "1970-01-01T00:00:01Z" }, { code: [1], at: null }] })).toEqual({ tag: "ok", value: { rows: [{ code: [], at: 1000 }, { code: [1] }] } });
  });

  it("gives an error for a schema that is not a JSON Schema, and does not throw", () => {
    for (const schema of [{ type: "text" }, 7, null, { $ref: "#/$defs/nowhere" }]) {
      const definition = checkShapeDefinition(custom(schema));
      expect(definition.tag === "err" && definition.error.path, JSON.stringify(schema)).toEqual(["schema"]);
      const data = checkShape(custom(schema), { rows: [] });
      expect(data.tag === "err" && data.error.path, JSON.stringify(schema)).toEqual(["schema"]);
    }
  });

  it("refuses a value of the kind json that JSON cannot hold, with its path", () => {
    const cycle: unknown[] = [];
    cycle.push(cycle);
    const errorPath = (code: unknown): unknown => {
      const result = checkShape(custom(true), { rows: [{ code }] });
      return result.tag === "err" ? result.error.path : "ok";
    };
    expect(errorPath({ a: [1, () => 1] })).toEqual(["rows", 0, "code", "a", 1]);
    expect(errorPath(cycle)).toEqual(["rows", 0, "code", 0]);
    expect(errorPath({ a: [1, null, "x", false] })).toBe("ok");
  });
});

describe("a document in the other entries", () => {
  it("binds with a map that a person writes, with each nested value", () => {
    for (const id of IDS) {
      const target = shape(id);
      const fit = DOCUMENT_FIXTURES[id]!.fit[0];
      const map: Record<string, PartMap> = Object.fromEntries(target.parts.map((part) => [part.name, { from: part.name, fields: Object.fromEntries(part.fields.map((f) => [f.name, f.name])) }]));
      const binding: Binding = { source: { kind: "any", name: "any" }, shape: id, map };
      expect(checkBinding(binding).tag).toBe("ok");
      const bound = bindRows(binding, fit);
      expect(bound.tag === "ok" && fit, id).toMatchObject(bound.tag === "ok" ? bound.value.data : {});
    }
  });

  it("is not a proposal for the flat fields of a source", () => {
    const lists = [
      { from: "a", fields: [{ name: "id", kind: "key" as const }, { name: "name", kind: "text" as const }] },
      { from: "b", rows: "one" as const, fields: [{ name: "id", kind: "key" as const }, { name: "layer", kind: "key" as const }, { name: "kind", kind: "text" as const }, { name: "title", kind: "text" as const }, { name: "text", kind: "text" as const }] },
    ];
    const proposed = proposeBindings({ lists }).map((p) => p.shape);
    expect(proposed).toContain("text");
    for (const id of IDS) expect(proposed).not.toContain(id);
  });

  it("goes to a component that accepts its shape, and a misfit gives a pointer into the document", () => {
    const record: ComponentRecord = {
      id: "diagram.map",
      version: "1.0.0",
      kind: "diagram",
      places: ["page"],
      title: "Map",
      hint: "A map.",
      icon: ["M3 6l6-2"],
      layer: "map",
      order: 1,
      accepts: [{ shape: "geo-map", min: 1 }],
      props: { type: "object" },
      actions: [],
      module: { href: "/shared/map/catalog.js", export: "mountMap" },
      fits: [],
      preview: { props: {} },
      tests: { fit: [], misfit: [] },
    };
    const rows = DOCUMENT_FIXTURES["geo-map"]!.fit[0];
    expect(validate([record], record.id, {}, rows)).toEqual([]);
    expect(rank([record], { rows }).map((r) => r.id)).toEqual(["diagram.map"]);
    expect(validate([record], record.id, {}, withValue(rows, ["layers", "0", "source", "license"], "")).map((p) => p.pointer)).toEqual(["/rows/layers/0/source/license"]);
  });
});

describe("shapeTables", () => {
  const tables = (id: string, data: unknown = DOCUMENT_FIXTURES[id]!.fit[0], of: Shape = shape(id)): ShapeTable[] => {
    const result = checkShape(of, data);
    if (result.tag === "err") throw new Error(shapeErrorText(result.error));
    return shapeTables(of, result.value);
  };

  it("gives the shapes of a board, with the words of an arrow", () => {
    expect(tables("board")).toEqual([
      {
        caption: "Shapes",
        head: ["Kind", "Text", "Layer"],
        rows: [["box", "Plan", "Main"], ["note", "", "Main"], ["text", "This week", "Back"], ["arrow", "from Plan to a point: first", "Main"], ["image", "map.png", "Main"]],
      },
    ]);
    // The text of an image comes before the name of its file.
    expect(tables("board", withValue(DOCUMENT_FIXTURES["board"]!.fit[0], ["shapes", "4", "text"], "The map of the trip"))[0]!.rows[4]![1]).toBe("The map of the trip");
    // An arrow to a shape with no text names the id of the shape.
    const data = withValue(DOCUMENT_FIXTURES["board"]!.fit[0], ["shapes", "3", "to"], { shape: "milk" });
    expect(tables("board", data)[0]!.rows[3]![1]).toBe("from Plan to milk: first");
  });

  it("gives the objects, the walls and the openings of a room", () => {
    const [objects, walls, openings] = tables("room");
    expect(objects).toEqual({ caption: "Objects", head: ["Name", "Kind", "Size (m)", "Place (m)"], rows: [["Desk", "desk", "1.6 × 0.75 × 0.74", "1.2, 4.55"], ["display", "display", "0.6 × 0.2 × 0.4", "0, 0.2"]] });
    expect(walls!.rows[1]).toEqual(["east", "6, 0", "6, 3"]);
    expect(openings!.rows[0]).toEqual(["door", "door", "south", "0.9", "2.05"]);
    // A room record with no scene has the same walls and no object.
    expect(tables("room", DOCUMENT_FIXTURES["room"]!.fit[1]).map((t) => t.rows.length)).toEqual([0, 3, 2]);
  });

  it("gives the features of a map with latitude first, and the source of each layer", () => {
    const [features, sources] = tables("geo-map");
    expect(features).toEqual({
      caption: "Features",
      head: ["Layer", "Name", "Kind", "Latitude, longitude"],
      rows: [["Park", "Park", "Polygon", ""], ["path", "7", "LineString", ""], ["Shelter", "Shelter", "Point", "45, 10"]],
    });
    expect(sources!.rows[0]).toEqual(["Park", "© Example mapmakers", "CC0 1.0", "2026-12-01"]);
    expect(tables("geo-map", DOCUMENT_FIXTURES["geo-map"]!.fit[1])[0]!.rows.at(-1)).toEqual(["all", "", "", ""]);
  });

  it("gives the title and the address or the text of a page", () => {
    const [first, , text] = DOCUMENT_FIXTURES["page"]!.fit;
    expect(tables("page", first)[0]!.rows).toEqual([["The guide", "https://example.com/guide?x=1#top", ""]]);
    expect(tables("page", text)[0]!.rows[0]![2]).toContain("<b>bold</b>");
  });

  it("gives one table for each part of a different shape, with ISO times and points", () => {
    expect(tables("lanes", { spans: [{ lane: "a", start: "2026-12-01T09:00:00Z", end: 9e15, note: { a: 1 } }] })).toEqual([
      { caption: "spans", head: ["lane", "start", "end", "note"], rows: [["a", "2026-12-01T09:00Z", "9000000000000000", '{"a":1}']] },
    ]);
    expect(tables("places", { places: [{ point: { lat: 1, lon: 2 } }, { point: { lat: 3, lon: 4 }, label: "x" }] })[0]!.rows).toEqual([["1, 2", ""], ["3, 4", "x"]]);
    expect(tables("options", { options: [] })).toEqual([{ caption: "options", head: ["id", "title", "summary"], rows: [] }]);
  });

  it("gives texts for values that JSON cannot hold", () => {
    const cycle: Record<string, unknown> = {};
    cycle["self"] = cycle;
    const rows = tables("table", { rows: [{ a: cycle, b: 10n, c: Symbol("x"), d: null }] })[0]!.rows;
    expect(rows[0]!.slice(1)).toEqual(["10", "Symbol(x)", ""]);
    expect(typeof rows[0]![0]).toBe("string");
  });

  it("gives the tables of the parts for another shape with the id of a document", () => {
    const own: Shape = { id: "page", title: "Page", description: "A page of a book.", parts: [{ name: "lines", description: "A line.", fields: [{ name: "words", kind: "text", role: "label", description: "The words." }] }] };
    expect(tables("page", { lines: [{ words: "One" }] }, own)).toEqual([{ caption: "lines", head: ["words"], rows: [["One"]] }]);
  });

  it("gives a cell for each column of each fixture", () => {
    for (const id of IDS) for (const fit of DOCUMENT_FIXTURES[id]!.fit) for (const t of tables(id, fit)) for (const row of t.rows) expect(row.length, `${id} ${t.caption}`).toBe(t.head.length);
  });
});
