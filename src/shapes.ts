/**
 * The data shapes: named types of rows, with typed fields and their roles. A viewer declares the shapes that it
 * accepts, so a chart plugs into any data of a shape. A shape is also a type of the registry: `shaped` tags data with
 * `TYPE_SYMBOL`, and `dispatch` gives it to the viewer of the type `shape:<id>`. This entry has one dependency,
 * `@mark1russell7/optional`. Its entry `/schema` checks the nested values of a document. The root entry keeps no dependency.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, isRecord, kindOf, pathText, readNumber, readText, readTime, type DecodeError, type Decoder, type Fields, type Path } from "@mark1russell7/optional/read";
import { schemaChecker, schemaDecoder, type JsonSchema } from "@mark1russell7/optional/schema";
import { DOCUMENT_SHAPES } from "./document-shapes.js";
import { firstNonJson } from "./fields.js";
import { SAFE_FIELD_NAME, SAFE_PART_NAME, isUnsafeName, unsafeNameOf } from "./names.js";
import { TYPE_SYMBOL, type DataType } from "./types.js";

export type { DecodeError, Path } from "@mark1russell7/optional/read";
export type { JsonSchema } from "@mark1russell7/optional/schema";
export { shapeTables, type ShapeTable } from "./shape-tables.js";

/**
 * The kind of the value of a field.
 *
 * - `number`: a finite number.
 * - `text`: a text with a character that is not a space.
 * - `key`: a text or a finite number, for example the id of a node.
 * - `time`: an ISO 8601 date, an ISO 8601 date and time with a zone, or a finite number of milliseconds since
 *   1970-01-01T00:00:00Z. A date with no time is the start of that day in UTC.
 * - `point`: a point of WGS84, `{ lat, lon }`, with a latitude from -90 to 90 and a longitude from -180 to 180.
 * - `json`: each value that JSON can hold, for example a list of records. The `schema` of the shape tells its form.
 */
export type FieldKind = "number" | "text" | "key" | "time" | "point" | "json";

/**
 * The role of a field: what a viewer does with it.
 *
 * - `measure`: an amount to plot, for example a value or a weight.
 * - `dimension`: a category that groups the rows, for example a series, a lane or a column.
 * - `time`: an instant on the time axis.
 * - `id`: the identity of a row. Each row of the part has a different id.
 * - `ref`: the id of a row of a part of the same data, for example the parent of a node.
 * - `position`: a place on the Earth.
 * - `label`: a text to show.
 * - `content`: a value that a viewer reads as a whole, for example the geometry of a drawing.
 */
export type FieldRole = "measure" | "dimension" | "time" | "id" | "ref" | "position" | "label" | "content";

/** A field of the rows of a part. */
export interface ShapeField {
  /** The name of the field in each row. It is not `__proto__`, `constructor` or `prototype`. */
  readonly name: string;
  /** The kind of the value. */
  readonly kind: FieldKind;
  /** The role of the field. */
  readonly role: FieldRole;
  /** A row can leave out an optional field, or give `null`. */
  readonly optional?: boolean;
  /** The smallest value of a field of the kind `number`. */
  readonly min?: number;
  /** The name of a field of the same row and kind. The value of this field is not smaller than the value of that field. */
  readonly atLeast?: string;
  /** The part whose `id` field the value names. With `acyclic`, the chain of the values ends at a row with no value. */
  readonly refers?: { readonly part: string; readonly acyclic?: boolean };
  /** One sentence about the field. */
  readonly description: string;
}

/** A part of the data of a shape: one array of rows. A part with no fields accepts each record. */
export interface ShapePart {
  /** The key of the array in the data. It is not `__proto__`, `constructor` or `prototype`. */
  readonly name: string;
  /** The fields of each row. A row can have more fields. The check keeps them. */
  readonly fields: readonly ShapeField[];
  /** The data can leave out an optional part. */
  readonly optional?: boolean;
  /** The smallest count of rows of the part. The default is 0. */
  readonly minRows?: number;
  /** The largest count of rows of the part. The default is no limit. */
  readonly maxRows?: number;
  /** One sentence about the part. */
  readonly description: string;
}

/** A shape: a named type of the data of a viewer. */
export interface Shape {
  /** The id, for example `time-series`. The registry type of the shape is `shape:<id>`. */
  readonly id: string;
  /** The title for a person. */
  readonly title: string;
  /** One sentence about the shape. */
  readonly description: string;
  /** The parts of the data. */
  readonly parts: readonly ShapePart[];
  /**
   * The JSON Schema (draft 2020-12) of the data, for the nested values of a document. `checkShape` applies it after the
   * checks of the fields, to the rows with their read values. A shape with no nested value needs no schema.
   */
  readonly schema?: JsonSchema;
}

/** A row after the check: each field of the kind `time` is a number of milliseconds. */
export type ShapeRow = Fields;

/** The data of a shape after the check: the rows of each part that the data has. */
export type ShapeData = Readonly<Record<string, readonly ShapeRow[]>>;

const field = (name: string, kind: FieldKind, role: FieldRole, description: string, more: Partial<ShapeField> = {}): ShapeField => ({ name, kind, role, description, ...more });

/** The shapes of splay, in the order of the list of the site. */
export const SHAPES: readonly Shape[] = [
  {
    id: "time-series",
    title: "Time series",
    description: "Values over time, in one or more series.",
    parts: [
      {
        name: "points",
        description: "One value at one time.",
        fields: [
          field("time", "time", "time", "The time of the value."),
          field("value", "number", "measure", "The value."),
          field("series", "text", "dimension", "The series of the value. The rows with no series are one series.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "categories",
    title: "Categories",
    description: "One value for each name.",
    parts: [
      {
        name: "items",
        description: "A name and its value.",
        fields: [field("name", "text", "dimension", "The name of the category."), field("value", "number", "measure", "The value of the category.")],
      },
    ],
  },
  {
    id: "distribution",
    title: "Distribution",
    description: "Many values of one quantity.",
    parts: [{ name: "values", description: "One value.", fields: [field("value", "number", "measure", "The value.")] }],
  },
  {
    id: "graph",
    title: "Graph",
    description: "Nodes and the edges between them.",
    parts: [
      {
        name: "nodes",
        description: "A node.",
        fields: [field("id", "key", "id", "The id of the node."), field("label", "text", "label", "The text of the node.", { optional: true })],
      },
      {
        name: "edges",
        description: "An edge from one node to another node.",
        fields: [
          field("source", "key", "ref", "The id of the start node.", { refers: { part: "nodes" } }),
          field("target", "key", "ref", "The id of the end node.", { refers: { part: "nodes" } }),
          field("weight", "number", "measure", "The weight of the edge.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "tree",
    title: "Tree",
    description: "Nodes, each with one parent or none.",
    parts: [
      {
        name: "nodes",
        description: "A node. A node with no parent is a root.",
        fields: [
          field("id", "key", "id", "The id of the node."),
          field("parent", "key", "ref", "The id of the parent node.", { optional: true, refers: { part: "nodes", acyclic: true } }),
          field("label", "text", "label", "The text of the node.", { optional: true }),
          field("value", "number", "measure", "The value of the node.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "table",
    title: "Table",
    description: "Rows of records with any fields.",
    parts: [{ name: "rows", description: "A record.", fields: [] }],
  },
  {
    id: "lanes",
    title: "Lanes",
    description: "Spans of time, each in one lane.",
    parts: [
      {
        name: "spans",
        description: "One span of time.",
        fields: [
          field("lane", "text", "dimension", "The lane of the span."),
          field("start", "time", "time", "The start of the span."),
          field("end", "time", "time", "The end of the span.", { atLeast: "start" }),
          field("label", "text", "label", "The text of the span.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "flow",
    title: "Flow",
    description: "Amounts that go from a source to a target.",
    parts: [
      {
        name: "links",
        description: "One amount from a source to a target.",
        fields: [
          field("source", "text", "dimension", "The name of the source."),
          field("target", "text", "dimension", "The name of the target."),
          field("amount", "number", "measure", "The amount.", { min: 0 }),
        ],
      },
    ],
  },
  {
    id: "matrix",
    title: "Matrix",
    description: "One value for each pair of a row and a column.",
    parts: [
      {
        name: "cells",
        description: "One cell.",
        fields: [
          field("row", "text", "dimension", "The row of the cell."),
          field("column", "text", "dimension", "The column of the cell."),
          field("value", "number", "measure", "The value of the cell."),
        ],
      },
    ],
  },
  {
    id: "places",
    title: "Places",
    description: "Values at points on the Earth.",
    parts: [
      {
        name: "places",
        description: "One value at one point.",
        fields: [
          field("point", "point", "position", "The point, as WGS84 latitude and longitude in degrees."),
          field("value", "number", "measure", "The value at the point.", { optional: true }),
          field("label", "text", "label", "The name of the place.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "sequence",
    title: "Sequence",
    description: "Rows in an order, for example the steps of a plan or the events of a day.",
    parts: [
      {
        name: "items",
        description: "One row. The order of the rows is the order of the sequence.",
        fields: [
          field("title", "text", "label", "The text of the row."),
          field("at", "key", "label", "The time or the label of the row, for example a date or a step number.", { optional: true }),
          field("state", "text", "dimension", "The state of the row, for example done.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "figures",
    title: "Figures",
    description: "From one to six values, each with a label.",
    parts: [
      {
        name: "figures",
        description: "One value and its label.",
        minRows: 1,
        maxRows: 6,
        fields: [
          field("label", "text", "label", "The label of the value."),
          field("value", "number", "measure", "The value."),
          field("unit", "text", "label", "The unit of the value.", { optional: true }),
          field("lo", "number", "measure", "The low end of the interval of the value.", { optional: true }),
          field("hi", "number", "measure", "The high end of the interval of the value.", { optional: true, atLeast: "lo" }),
          field("tone", "text", "dimension", "The tone of the value, for example good or bad.", { optional: true }),
        ],
      },
    ],
  },
  {
    id: "options",
    title: "Options",
    description: "Choices to compare, with their measures and at most one recommended choice.",
    parts: [
      {
        name: "options",
        description: "One choice.",
        fields: [
          field("id", "key", "id", "The id of the choice."),
          field("title", "text", "label", "The title of the choice."),
          field("summary", "text", "label", "One sentence about the choice.", { optional: true }),
        ],
      },
      {
        name: "measures",
        description: "One measure of one choice.",
        optional: true,
        fields: [
          field("option", "key", "ref", "The id of the choice.", { refers: { part: "options" } }),
          field("name", "text", "dimension", "The name of the measure."),
          field("value", "number", "measure", "The value of the measure."),
          field("unit", "text", "label", "The unit of the value.", { optional: true }),
          field("lo", "number", "measure", "The low end of the interval of the value.", { optional: true }),
          field("hi", "number", "measure", "The high end of the interval of the value.", { optional: true, atLeast: "lo" }),
        ],
      },
      {
        name: "recommended",
        description: "The recommended choice.",
        optional: true,
        maxRows: 1,
        fields: [field("option", "key", "ref", "The id of the recommended choice.", { refers: { part: "options" } })],
      },
    ],
  },
  {
    id: "text",
    title: "Text",
    description: "One plain text. A viewer shows it as text and not as HTML.",
    parts: [{ name: "text", description: "The text.", minRows: 1, maxRows: 1, fields: [field("text", "text", "label", "The text.")] }],
  },
  ...DOCUMENT_SHAPES,
];

/** This function gives the shape of an id among `shapes`, or `undefined`. */
export function shapeById(id: string, shapes: readonly Shape[] = SHAPES): Shape | undefined {
  return shapes.find((shape) => shape.id === id);
}

/** This function gives the registry type of a shape: `shape:<id>`. */
export function shapeType(id: string): DataType {
  return `shape:${id}`;
}

/**
 * This function gives a copy of `data` with the registry type of the shape `id` in `TYPE_SYMBOL`. `dispatch` then gives
 * the data to the viewer of the type `shape:<id>`. The function does not check the data: call `checkShape` first.
 */
export function shaped<T extends object>(id: string, data: T): T & { readonly [TYPE_SYMBOL]: string } {
  return { ...data, [TYPE_SYMBOL]: shapeType(id) };
}

const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });

const KIND_TEXT: Readonly<Record<FieldKind, string>> = {
  number: "number",
  text: "text",
  key: "text or number",
  time: "ISO 8601 time or number of milliseconds",
  point: "point { lat, lon }",
  json: "JSON value",
};

/** This function reads one value of a kind. It gives `undefined` for a value of a different kind. */
function readKind(kind: FieldKind, value: unknown): unknown {
  switch (kind) {
    case "number":
      return readNumber(value);
    case "text":
      return readText(value);
    case "key":
      return readNumber(value) ?? readText(value);
    case "time":
      return readNumber(value) ?? readTime(value);
    case "point": {
      const lat = readNumber(fieldOf(value, "lat"));
      const lon = readNumber(fieldOf(value, "lon"));
      if (lat === undefined || lon === undefined || lat < -90 || lat > 90 || lon < -180 || lon > 180) return undefined;
      return { lat, lon };
    }
    case "json":
      return value;
  }
}

/** This function gives the text of the counts of rows that a part accepts, for example `1 to 6 rows`. */
function countText(min: number, max: number | undefined): string {
  const rows = (count: number): string => (count === 1 ? "1 row" : `${count} rows`);
  if (max === undefined) return `${rows(min)} or more`;
  if (min === max) return rows(min);
  return min === 0 ? `${rows(max)} or fewer` : `${min} to ${rows(max)}`;
}

/** This function checks the rows of one part, field by field, and gives the rows with their read values. */
function checkRows(part: ShapePart, rows: unknown, at: Path): Result<readonly ShapeRow[], DecodeError> {
  if (!Array.isArray(rows)) return fail(at, "array of rows", rows);
  const min = part.minRows ?? 0;
  if (rows.length < min || rows.length > (part.maxRows ?? rows.length)) return fail(at, `array of ${countText(min, part.maxRows)} (it has ${rows.length})`, rows);
  const out: ShapeRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row: unknown = rows[i];
    if (!isRecord(row)) return fail([...at, i], "record", row);
    // The name of a field is data, so it is not the key of a write to a record: the read values go to a map.
    const values = new Map<string, unknown>();
    const absent: string[] = [];
    for (const f of part.fields) {
      const value = fieldOf(row, f.name);
      const path = [...at, i, f.name];
      if (value === undefined || value === null) {
        if (f.optional) {
          absent.push(f.name);
          continue;
        }
        return fail(path, KIND_TEXT[f.kind], value);
      }
      if (f.kind === "json") {
        const bad = firstNonJson(value, path);
        if (bad !== undefined) return err(bad);
      }
      const got = readKind(f.kind, value);
      if (got === undefined) return fail(path, KIND_TEXT[f.kind], value);
      if (f.min !== undefined && (got as number) < f.min) return fail(path, `number of at least ${f.min}`, value);
      values.set(f.name, got);
    }
    // A spread and `Object.fromEntries` make an own field for each key, also for the key `__proto__`. The spread
    // keeps the fields of the row with a symbol key. A delete removes only an own field.
    const read: Record<string, unknown> = { ...row, ...Object.fromEntries(values) };
    for (const name of absent) delete read[name];
    for (const f of part.fields) {
      if (f.atLeast === undefined) continue;
      const value = fieldOf(read, f.name);
      const least = fieldOf(read, f.atLeast);
      if (value === undefined || least === undefined) continue;
      if ((value as number) < (least as number)) return fail([...at, i, f.name], `value not smaller than ${f.atLeast}`, fieldOf(row, f.name));
    }
    out.push(read);
  }
  return ok(out);
}

/** The key of an id in a set: a number and a text of the same digits are two different ids. */
const idKey = (value: unknown): string => `${typeof value}:${String(value)}`;

/**
 * This function checks the ids of each part and the refs to them, after the check of the rows. It reads only the own
 * fields of a row: a row does not have the field `valueOf` because its prototype has a function of that name.
 */
function checkLinks(shape: Shape, data: ReadonlyMap<string, readonly ShapeRow[]>): Result<true, DecodeError> {
  const ids = new Map<string, Map<string, number>>();
  for (const part of shape.parts) {
    const idField = part.fields.find((f) => f.role === "id");
    const rows = data.get(part.name);
    if (idField === undefined || rows === undefined) continue;
    const seen = new Map<string, number>();
    for (let i = 0; i < rows.length; i++) {
      const id = fieldOf(rows[i], idField.name);
      const key = idKey(id);
      if (seen.has(key)) return fail([part.name, i, idField.name], "unique id", id);
      seen.set(key, i);
    }
    ids.set(part.name, seen);
  }
  for (const part of shape.parts) {
    const rows = data.get(part.name);
    if (rows === undefined) continue;
    for (const f of part.fields) {
      if (f.refers === undefined) continue;
      const target = ids.get(f.refers.part);
      for (let i = 0; i < rows.length; i++) {
        const value = fieldOf(rows[i], f.name);
        if (value === undefined) continue;
        if (target === undefined || !target.has(idKey(value))) return fail([part.name, i, f.name], `id of a row of ${f.refers.part}`, value);
      }
      if (f.refers.acyclic && f.refers.part === part.name) {
        const cycle = firstCycle(rows, f.name, target!);
        if (cycle !== undefined) return fail([part.name, cycle, f.name], "chain that ends at a row with no " + f.name, fieldOf(rows[cycle], f.name));
      }
    }
  }
  return ok(true);
}

/** This function gives the index of the first row whose chain of `name` comes back to a row of the chain, or `undefined`. */
function firstCycle(rows: readonly ShapeRow[], name: string, index: ReadonlyMap<string, number>): number | undefined {
  // 0: not seen, 1: on the chain of this walk, 2: its chain ends at a root.
  const state = new Uint8Array(rows.length);
  for (let start = 0; start < rows.length; start++) {
    const chain: number[] = [];
    let at: number | undefined = start;
    while (at !== undefined && state[at] === 0) {
      state[at] = 1;
      chain.push(at);
      const next = fieldOf(rows[at], name);
      at = next === undefined ? undefined : index.get(idKey(next));
    }
    if (at !== undefined && state[at] === 1) return Math.min(...chain.slice(chain.indexOf(at)));
    for (const i of chain) state[i] = 2;
  }
  return undefined;
}

/** The decoder of each JSON Schema of a shape. A shape is data that does not change, so one read is enough. */
const decoders = new WeakMap<object, Result<Decoder<unknown>, DecodeError>>();

/** This function gives the decoder of the JSON Schema of a shape, or the first problem of the schema. */
function decoderOf(schema: unknown): Result<Decoder<unknown>, DecodeError> {
  const known = isRecord(schema) ? decoders.get(schema) : undefined;
  if (known !== undefined) return known;
  const checker = schemaChecker(schema);
  const problem = checker.tag === "err" ? checker.error[0] : undefined;
  const made: Result<Decoder<unknown>, DecodeError> =
    checker.tag === "ok" ? ok(schemaDecoder(checker.value)) : fail(["schema"], `JSON Schema of draft 2020-12 (${problem?.pointer ?? ""}: ${problem?.problem ?? "a problem"})`, schema);
  if (isRecord(schema)) decoders.set(schema, made);
  return made;
}

/**
 * This function checks data against a shape. The data is a record with one array of rows for each part. The result
 * has the rows with their read values: a time is a number of milliseconds, and an absent optional field is gone. The
 * error names the path of the first bad field, for example `["points", 3, "value"]`, and the expected value.
 *
 * The check examines, in this order: the record, each part (its count of rows) and each row, each field of a row (its
 * kind, `min` and `atLeast`), the unique ids of each part, and each ref (it names a row, and an `acyclic` chain ends at
 * a root). The last check is the `schema` of the shape, on the rows with their read values. Its path can go into a nested
 * value, for example `["layers", 0, "features", 2, "geometry"]`.
 *
 * Before the data, the check refuses a shape with a part or a field of the name `__proto__`, `constructor` or
 * `prototype`, because a write of such a key can change the prototype of a record. The path of that error is the name
 * of the part, and then the name of the field. `checkShapeDefinition` refuses the same names in a shape that is data.
 */
export function checkShape(shape: Shape, data: unknown): Result<ShapeData, DecodeError> {
  const unsafe = unsafeNameOf(shape);
  if (unsafe !== undefined) return fail(unsafe, unsafe.length === 1 ? SAFE_PART_NAME : SAFE_FIELD_NAME, unsafe[unsafe.length - 1]);
  if (!isRecord(data)) return fail([], "record", data);
  // The name of a part is data, so it is not the key of a write to a record: the rows of each part go to a map.
  const parts = new Map<string, readonly ShapeRow[]>();
  for (const part of shape.parts) {
    const rows = fieldOf(data, part.name);
    if (rows === undefined && part.optional) continue;
    const result = checkRows(part, rows, [part.name]);
    if (result.tag === "err") return result;
    parts.set(part.name, result.value);
  }
  const links = checkLinks(shape, parts);
  if (links.tag === "err") return links;
  // `Object.fromEntries` makes an own field for each key.
  const read = Object.fromEntries(parts);
  if (shape.schema === undefined) return ok(read);
  const decoder = decoderOf(shape.schema);
  if (decoder.tag === "err") return decoder;
  const decoded = decoder.value(read);
  return decoded.tag === "err" ? decoded : ok(read);
}

/** This function gives the text of a check error for a person, for example `$.points[3].value: expected number, found string`. */
export function shapeErrorText(error: DecodeError): string {
  return `${pathText(error.path)}: expected ${error.expected}, found ${error.found}`;
}

const NAME = /^[a-z][a-z0-9-]*$/;
const FIELD_NAME = /^[A-Za-z_][\w]*$/;
const KINDS: readonly FieldKind[] = ["number", "text", "key", "time", "point", "json"];
const ROLES: readonly FieldRole[] = ["measure", "dimension", "time", "id", "ref", "position", "label", "content"];

/**
 * This function checks a shape that is data, for example a shape of a JSON file. The error names the path of the first
 * bad field of the shape. The rules: an id of lower case words with hyphens, one part or more, part names and field
 * names that are unique, a known kind and role, `min` only on a number, `atLeast` that names an earlier field of the
 * same kind, at most one `id` field in a part, and a `refers` that names a part with an `id` field of the kind `key`.
 * The `minRows` of a part is an integer of 0 or more. Its `maxRows` is an integer of 1 or more, not smaller than `minRows`.
 * The `schema` of the shape is a JSON Schema of draft 2020-12.
 *
 * A part name and a field name are not `__proto__`, `constructor` or `prototype`. The names become the keys of the
 * records of the data, and a write of such a key can change the prototype of a record.
 */
export function checkShapeDefinition(shape: unknown): Result<Shape, DecodeError> {
  if (!isRecord(shape)) return fail([], "record", shape);
  const id = fieldOf(shape, "id");
  if (typeof id !== "string" || !NAME.test(id)) return fail(["id"], "id of lower case words with hyphens", id);
  for (const key of ["title", "description"]) {
    if (readText(fieldOf(shape, key)) === undefined) return fail([key], "text", fieldOf(shape, key));
  }
  const parts = fieldOf(shape, "parts");
  if (!Array.isArray(parts) || parts.length === 0) return fail(["parts"], "array of one part or more", parts);
  const partNames = new Map<string, unknown>();
  for (let p = 0; p < parts.length; p++) {
    const part: unknown = parts[p];
    if (!isRecord(part)) return fail(["parts", p], "record", part);
    const name = fieldOf(part, "name");
    if (typeof name !== "string" || !FIELD_NAME.test(name) || partNames.has(name)) return fail(["parts", p, "name"], "unique part name", name);
    if (isUnsafeName(name)) return fail(["parts", p, "name"], SAFE_PART_NAME, name);
    partNames.set(name, part);
    if (readText(fieldOf(part, "description")) === undefined) return fail(["parts", p, "description"], "text", fieldOf(part, "description"));
    const optional = fieldOf(part, "optional");
    if (optional !== undefined && typeof optional !== "boolean") return fail(["parts", p, "optional"], "boolean", optional);
    const minRows = fieldOf(part, "minRows");
    if (minRows !== undefined && !(Number.isInteger(minRows) && (minRows as number) >= 0)) return fail(["parts", p, "minRows"], "integer of 0 or more", minRows);
    const maxRows = fieldOf(part, "maxRows");
    if (maxRows !== undefined && !(Number.isInteger(maxRows) && (maxRows as number) >= Math.max(1, (minRows as number | undefined) ?? 0))) {
      return fail(["parts", p, "maxRows"], "integer of 1 or more, not smaller than minRows", maxRows);
    }
    const fields = fieldOf(part, "fields");
    if (!Array.isArray(fields)) return fail(["parts", p, "fields"], "array of fields", fields);
    const seen = new Map<string, FieldKind>();
    let idFields = 0;
    for (let i = 0; i < fields.length; i++) {
      const f: unknown = fields[i];
      const at: Path = ["parts", p, "fields", i];
      if (!isRecord(f)) return fail(at, "record", f);
      const fname = fieldOf(f, "name");
      if (typeof fname !== "string" || !FIELD_NAME.test(fname) || seen.has(fname)) return fail([...at, "name"], "unique field name", fname);
      if (isUnsafeName(fname)) return fail([...at, "name"], SAFE_FIELD_NAME, fname);
      const kind = fieldOf(f, "kind");
      if (!KINDS.includes(kind as FieldKind)) return fail([...at, "kind"], `one of ${KINDS.join(", ")}`, kind);
      const role = fieldOf(f, "role");
      if (!ROLES.includes(role as FieldRole)) return fail([...at, "role"], `one of ${ROLES.join(", ")}`, role);
      if (readText(fieldOf(f, "description")) === undefined) return fail([...at, "description"], "text", fieldOf(f, "description"));
      const fopt = fieldOf(f, "optional");
      if (fopt !== undefined && typeof fopt !== "boolean") return fail([...at, "optional"], "boolean", fopt);
      const min = fieldOf(f, "min");
      if (min !== undefined && (kind !== "number" || readNumber(min) === undefined)) return fail([...at, "min"], "number on a field of the kind number", min);
      const atLeast = fieldOf(f, "atLeast");
      if (atLeast !== undefined && (typeof atLeast !== "string" || seen.get(atLeast) !== kind || (kind !== "number" && kind !== "time"))) {
        return fail([...at, "atLeast"], "name of an earlier number or time field of the same kind", atLeast);
      }
      if (role === "id") {
        idFields++;
        if (kind !== "key" || idFields > 1 || fopt === true) return fail([...at, "role"], "one required id field of the kind key in a part", role);
      }
      seen.set(fname, kind as FieldKind);
    }
  }
  for (let p = 0; p < parts.length; p++) {
    const fields = fieldOf(parts[p], "fields") as readonly unknown[];
    for (let i = 0; i < fields.length; i++) {
      const refers = fieldOf(fields[i], "refers");
      if (refers === undefined) continue;
      const at: Path = ["parts", p, "fields", i, "refers"];
      const target = partNames.get(fieldOf(refers, "part") as string);
      const targetFields = fieldOf(target, "fields");
      const hasId = Array.isArray(targetFields) && targetFields.some((f) => fieldOf(f, "role") === "id");
      if (!isRecord(refers) || !hasId) return fail([...at, "part"], "name of a part with an id field", fieldOf(refers, "part"));
      if (fieldOf(fields[i], "kind") !== "key") return fail(["parts", p, "fields", i, "kind"], "key on a field with refers", fieldOf(fields[i], "kind"));
      const acyclic = fieldOf(refers, "acyclic");
      if (acyclic !== undefined && typeof acyclic !== "boolean") return fail([...at, "acyclic"], "boolean", acyclic);
    }
  }
  const schema = fieldOf(shape, "schema");
  if (schema !== undefined) {
    const decoder = decoderOf(schema);
    if (decoder.tag === "err") return decoder;
  }
  return ok(shape as unknown as Shape);
}

/** A viewer declaration: the id of a viewer and the shapes that it accepts. */
export interface ViewerDeclaration {
  /** The id of the viewer. */
  readonly id: string;
  /** The title for a person. */
  readonly title: string;
  /** The ids of the shapes that the viewer accepts. The id `*` accepts each shape. */
  readonly accepts: readonly string[];
}

/**
 * This function gives the viewers that accept the shape `id`, in the order of `viewers`. The viewers that name the
 * shape come first, and the viewers that accept each shape (`*`) come after them.
 */
export function viewersOf<V extends ViewerDeclaration>(viewers: readonly V[], id: string): V[] {
  const named = viewers.filter((viewer) => viewer.accepts.includes(id));
  const any = viewers.filter((viewer) => !viewer.accepts.includes(id) && viewer.accepts.includes("*"));
  return [...named, ...any];
}
