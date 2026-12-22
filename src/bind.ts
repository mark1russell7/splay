/**
 * The bindings: a viewer gets its data from a source by a binding, which is data, and not by code. A binding names a
 * source, a shape and the field of a source row for each field of the shape. `checkBinding` checks a binding document.
 * `bindRows` maps the output of a source to the data of the shape, and checks it. `proposeBindings` gives the bindings
 * that the fields of a source can fill. `bindOnce` and `bindLive` read a source through an adapter of the host.
 *
 * This entry names no kind of source and no language of steps: the host gives an adapter for each kind, and a step
 * runner. The entry has one dependency, `@mark1russell7/optional`. The root entry keeps no dependency.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, isPlainObject, isRecord, kindOf, parsePointer, pathText, readPointer, type DecodeError, type Fields, type Path } from "@mark1russell7/optional/read";
import { isName, refuseOthers } from "./fields.js";
import { SAFE_FIELD_NAME, UNSAFE_NAMES_TEXT, isUnsafeName, unsafeNameOf } from "./names.js";
import { SHAPES, checkShape, shapeById, type FieldKind, type FieldRole, type Shape, type ShapeData, type ShapeField, type ShapePart } from "./shapes.js";

/** A reference of an argument: the name of a field of the page state, or of the payload of an event. */
export type ArgReference = { readonly $state: string } | { readonly $event: string };

/**
 * An argument of a source: a JSON literal, a reference, or a list or a record of arguments. An argument holds no
 * expression. A record with a key that starts with `$` is a reference, and it has only that key.
 */
export type Arg = string | number | boolean | null | ArgReference | readonly Arg[] | { readonly [key: string]: Arg };

/** A source of rows, as data. The host has one adapter for each kind of source. */
export interface Source {
  /** The kind of the source. It names the adapter of the host. */
  readonly kind: string;
  /** The name of the source in its kind. */
  readonly name: string;
  /** The arguments of the read, for example the id of one record. */
  readonly args?: Readonly<Record<string, Arg>>;
}

/** The map of one part of a shape: where its rows are, and the field of a source row for each field of the part. */
export interface PartMap {
  /** The key of the rows in the output of the source. With no `from`, the output is the rows. A record is one row. */
  readonly from?: string;
  /**
   * The name of the field of a source row, for each field of the part. A name is one key of the row: a dot does not
   * split it. The mapped row has only these fields. A part with no fields keeps each row as it is when the map is empty.
   * The name of a field of the part is not `__proto__`, `constructor` or `prototype`. The name of a source field can be.
   */
  readonly fields: Readonly<Record<string, string>>;
  /**
   * The path of a nested value in a source row, for each field of the part that has no name in `fields`. A path is a
   * JSON Pointer (RFC 6901) with one step or more: `/cost/usd` reads the field `usd` of the record `cost`, and
   * `/tags/0` reads the first item of the list `tags`. A path with no value in a row leaves out the field.
   */
  readonly paths?: Readonly<Record<string, string>>;
}

/** A step of a binding: a program that changes the source rows of one part before the map, for example a filter. */
export interface Step {
  /** The program, as data in the language of the step runner of the host. */
  readonly program: Fields;
  /** The largest count of rows that the step gives. `bindRows` cuts the rows after it. */
  readonly limit: number;
  /** The time budget of the step in milliseconds. The runner holds it. */
  readonly budgetMs?: number;
  /** The part whose rows the step changes. A binding that maps two parts or more names it. */
  readonly part?: string;
}

/** A binding: a source, the id of a shape, the map of each part of the shape, and the steps. */
export interface Binding {
  /** The source of the rows. */
  readonly source: Source;
  /** The id of the shape. */
  readonly shape: string;
  /** The map of each part, by the name of the part. Each required part has a map. */
  readonly map: Readonly<Record<string, PartMap>>;
  /** The steps, in their order. Each step runs on the rows of its part before the map. */
  readonly steps?: readonly Step[];
}

/** The context of a step: the page state that its program can read, and the part of its rows. */
export interface StepContext {
  /** The page state. */
  readonly state: Fields;
  /** The name of the part. */
  readonly part: string;
}

/**
 * A step runner: the function of the host that runs the program of a step on rows. It gives the rows of the result, or
 * the text of an error. This entry has no runner, so the package needs no program language.
 */
export type StepRunner = (step: Step, rows: readonly unknown[], context: StepContext) => Result<readonly unknown[], string>;

/**
 * The stage of a bind error. It tells which document holds the path of the error.
 *
 * - `binding`: the binding document is bad, or the host has no adapter for its kind. The path is in the binding.
 * - `args`: the state or the event lacks a field that an argument names. The path is in the binding.
 * - `source`: the read failed, or the output has no rows. The path is in the output of the source.
 * - `step`: the options have no step runner, or the runner gave an error. The path is in the binding.
 * - `shape`: the rows do not fit the shape. The path is in the data of the shape.
 */
export type BindStage = "binding" | "args" | "source" | "step" | "shape";

/** The error of a bind: the path of the first bad field, the expected value, the found kind and the stage. */
export interface BindError extends DecodeError {
  /** The stage of the error. */
  readonly stage: BindStage;
  /** The field of the source row that gave the bad field of the shape: its name, or its path as a JSON Pointer. */
  readonly sourceField?: string;
  /** The error text of a step runner, or the value that a failed read gave. */
  readonly cause?: unknown;
}

/** A cut of rows: a step gave more rows than its limit. */
export interface StepCut {
  /** The index of the step in the binding. */
  readonly step: number;
  /** The part of the rows. */
  readonly part: string;
  /** The limit of the step: the count of the rows that stay. */
  readonly limit: number;
  /** The count of the rows before the cut. */
  readonly total: number;
}

/** The result of a bind: the shape, its checked data and the cuts of the steps. */
export interface Bound {
  /** The shape of the binding. */
  readonly shape: Shape;
  /** The data of the shape, after `checkShape`. */
  readonly data: ShapeData;
  /** The cuts, in the order of the steps. A viewer shows a mark for a cut, because the data is not complete. */
  readonly cuts: readonly StepCut[];
}

/** The values that a reference of an argument reads. */
export interface ArgValues {
  /** The page state. An argument `{ $state: name }` reads the field `name` of it. */
  readonly state?: Fields;
  /** The payload of the event that started the read. An argument `{ $event: name }` reads the field `name` of it. */
  readonly event?: Fields;
}

/** The options of a bind. */
export interface BindOptions extends ArgValues {
  /** The shapes that a binding can name. The default is `SHAPES`. */
  readonly shapes?: readonly Shape[];
  /** The step runner of the host. A binding with steps needs it. */
  readonly runStep?: StepRunner;
}

const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });
const bindFail = (stage: BindStage, path: Path, expected: string, value: unknown): Result<never, BindError> => err({ stage, path, expected, found: kindOf(value) });
const REFERENCE = "reference { $state: name } or { $event: name }";
const POINTER = "path of a source field: a JSON Pointer with one step or more, for example /cost/usd";

/** This function tells if a value is a path to a field in a row: a JSON Pointer with one step or more. */
const isRowPath = (value: unknown): value is string => typeof value === "string" && (parsePointer(value)?.length ?? 0) > 0;

/**
 * This function reads one argument. With no `values`, it only checks the form and gives the argument. With `values`,
 * it gives the argument with the value of each reference.
 */
function readArg(value: unknown, at: Path, values: ArgValues | undefined): Result<unknown, DecodeError> {
  if (value === null || typeof value === "string" || typeof value === "boolean") return ok(value);
  if (typeof value === "number") return Number.isFinite(value) ? ok(value) : fail(at, "finite number", value);
  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = readArg(value[i], [...at, i], values);
      if (item.tag === "err") return item;
      items.push(item.value);
    }
    return ok(items);
  }
  if (!isPlainObject(value)) return fail(at, `JSON literal or ${REFERENCE}`, value);
  const keys = Object.keys(value);
  const mark = keys.find((key) => key.startsWith("$"));
  if (mark !== undefined) {
    const name = value[mark];
    if (keys.length !== 1 || (mark !== "$state" && mark !== "$event") || !isName(name)) return fail(at, REFERENCE, value);
    if (values === undefined) return ok(value);
    const found = fieldOf(mark === "$state" ? values.state : values.event, name);
    return found === undefined ? fail(at, `${mark === "$state" ? "state" : "event"} field ${JSON.stringify(name)}`, found) : ok(found);
  }
  const entries: [string, unknown][] = [];
  for (const key of keys) {
    const item = readArg(value[key], [...at, key], values);
    if (item.tag === "err") return item;
    entries.push([key, item.value]);
  }
  // `Object.fromEntries` makes an own field also for the key `__proto__`.
  return ok(Object.fromEntries(entries));
}

/** This function reads the arguments of a source: a record of arguments, with no `$` at the start of a name. */
function readArgs(args: unknown, at: Path, values: ArgValues | undefined): Result<Fields, DecodeError> {
  if (args === undefined) return ok({});
  if (!isPlainObject(args)) return fail(at, "record of arguments", args);
  const entries: [string, unknown][] = [];
  for (const [key, value] of Object.entries(args)) {
    if (key.startsWith("$")) return fail([...at, key], "name of an argument with no $ at its start", value);
    const item = readArg(value, [...at, key], values);
    if (item.tag === "err") return item;
    entries.push([key, item.value]);
  }
  return ok(Object.fromEntries(entries));
}

/**
 * This function gives the arguments of a source with the value of each reference. `{ $state: "picked" }` becomes the
 * field `picked` of `values.state`, and `{ $event: "id" }` becomes the field `id` of `values.event`. A literal stays
 * the same. A reference to an absent field is an error with the path of the argument, for example `["id"]`.
 */
export function resolveArgs(args: Readonly<Record<string, Arg>> | undefined, values: ArgValues = {}): Result<Fields, DecodeError> {
  return readArgs(args, [], values);
}

/**
 * This function checks a binding document, for example a binding of a JSON file. The error names the path of the first
 * bad field of the binding. The rules:
 *
 * - The binding has only the fields `source`, `shape`, `map` and `steps`.
 * - The source has a kind and a name. Each argument is a JSON literal or a reference, with no expression.
 * - The shape is the id of a shape of `shapes`. No part and no field of the shape has the name `__proto__`,
 *   `constructor` or `prototype`.
 * - The map names only parts of the shape, and each required part has a map.
 * - The map of a part names only fields of the part. Each required field has the name of a source field in `fields`, or
 *   the path of a nested value in `paths`. No field has the two. The map of a part with no fields names each field
 *   other than `__proto__`, `constructor` and `prototype`.
 * - A step has a program that is a record, and a row limit of 1 or more. Its time budget is above 0.
 * - A step names a mapped part. A binding that maps one part can leave out the name.
 */
export function checkBinding(definition: unknown, shapes: readonly Shape[] = SHAPES): Result<Binding, DecodeError> {
  if (!isRecord(definition)) return fail([], "record", definition);
  const others = refuseOthers(definition, ["source", "shape", "map", "steps"], []);
  if (others.tag === "err") return others;

  const source = fieldOf(definition, "source");
  if (!isRecord(source)) return fail(["source"], "record", source);
  const sourceOthers = refuseOthers(source, ["kind", "name", "args"], ["source"]);
  if (sourceOthers.tag === "err") return sourceOthers;
  for (const key of ["kind", "name"]) {
    if (!isName(fieldOf(source, key))) return fail(["source", key], "text", fieldOf(source, key));
  }
  const args = readArgs(fieldOf(source, "args"), ["source", "args"], undefined);
  if (args.tag === "err") return args;

  const id = fieldOf(definition, "shape");
  const shape = typeof id === "string" ? shapeById(id, shapes) : undefined;
  if (shape === undefined) return fail(["shape"], `id of a shape: ${shapes.map((s) => s.id).join(", ")}`, id);
  // The names of a shape become the keys of the records of its data. A write of an unsafe key can change a prototype.
  if (unsafeNameOf(shape) !== undefined) return fail(["shape"], `id of a shape with part names and field names other than ${UNSAFE_NAMES_TEXT}`, id);

  const map = fieldOf(definition, "map");
  if (!isRecord(map)) return fail(["map"], "record", map);
  const partNames = shape.parts.map((part) => part.name);
  for (const name of Object.keys(map)) {
    if (!partNames.includes(name)) return fail(["map", name], `part of the shape ${shape.id}: ${partNames.join(", ")}`, map[name]);
  }
  for (const part of shape.parts) {
    const partMap = fieldOf(map, part.name);
    const at: Path = ["map", part.name];
    if (partMap === undefined && part.optional) continue;
    if (!isRecord(partMap)) return fail(at, "map of the part", partMap);
    const partOthers = refuseOthers(partMap, ["from", "fields", "paths"], at);
    if (partOthers.tag === "err") return partOthers;
    const from = fieldOf(partMap, "from");
    if (from !== undefined && !isName(from)) return fail([...at, "from"], "key of the rows in the output", from);
    const fields = fieldOf(partMap, "fields");
    if (!isRecord(fields)) return fail([...at, "fields"], "record", fields);
    const paths = fieldOf(partMap, "paths");
    if (paths !== undefined && !isRecord(paths)) return fail([...at, "paths"], "record of paths", paths);
    const fieldNames = part.fields.map((f) => f.name);
    for (const [key, record] of [["fields", fields], ["paths", paths ?? {}]] as const) {
      for (const [name, sourceField] of Object.entries(record)) {
        const here: Path = [...at, key, name];
        if (isUnsafeName(name)) return fail(here, SAFE_FIELD_NAME, sourceField);
        if (fieldNames.length > 0 && !fieldNames.includes(name)) return fail(here, `field of the part ${part.name}: ${fieldNames.join(", ")}`, sourceField);
        if (key === "fields" && !isName(sourceField)) return fail(here, "name of a source field", sourceField);
        if (key === "paths" && !isRowPath(sourceField)) return fail(here, POINTER, sourceField);
        if (key === "paths" && fieldOf(fields, name) !== undefined) return fail(here, "path of a field with no name in fields", sourceField);
      }
    }
    for (const f of part.fields) {
      if (!f.optional && fieldOf(fields, f.name) === undefined && fieldOf(paths, f.name) === undefined) return fail([...at, "fields", f.name], "name of a source field", undefined);
    }
  }

  const steps = fieldOf(definition, "steps");
  if (steps !== undefined) {
    if (!Array.isArray(steps)) return fail(["steps"], "array of steps", steps);
    const mapped = Object.keys(map);
    for (let i = 0; i < steps.length; i++) {
      const step: unknown = steps[i];
      const at: Path = ["steps", i];
      if (!isRecord(step)) return fail(at, "record", step);
      const stepOthers = refuseOthers(step, ["program", "limit", "budgetMs", "part"], at);
      if (stepOthers.tag === "err") return stepOthers;
      const program = fieldOf(step, "program");
      if (!isPlainObject(program)) return fail([...at, "program"], "record of a program", program);
      const limit = fieldOf(step, "limit");
      if (!(Number.isInteger(limit) && (limit as number) >= 1)) return fail([...at, "limit"], "integer of 1 or more", limit);
      const budget = fieldOf(step, "budgetMs");
      if (budget !== undefined && !(typeof budget === "number" && Number.isFinite(budget) && budget > 0)) return fail([...at, "budgetMs"], "number of milliseconds above 0", budget);
      const part = fieldOf(step, "part");
      if (part === undefined ? mapped.length !== 1 : !(typeof part === "string" && mapped.includes(part))) return fail([...at, "part"], `mapped part: ${mapped.join(", ")}`, part);
    }
  }
  return ok(definition as unknown as Binding);
}

/** This function maps the output of a source to the data of the shape of a checked binding, and checks the data. */
function bindChecked(binding: Binding, shape: Shape, output: unknown, options: BindOptions): Result<Bound, BindError> {
  const steps = binding.steps ?? [];
  const only = Object.keys(binding.map)[0];
  // The name of a part is data, so it is not the key of a write to a record: the rows of each part go to a list.
  const parts: [string, readonly unknown[]][] = [];
  const cuts: StepCut[] = [];
  for (const part of shape.parts) {
    const partMap = fieldOf(binding.map, part.name) as PartMap | undefined;
    if (partMap === undefined) continue;
    const at: Path = partMap.from === undefined ? [] : [partMap.from];
    const picked = partMap.from === undefined ? output : fieldOf(output, partMap.from);
    if (part.optional && (picked === undefined || picked === null)) continue;
    if (!Array.isArray(picked) && !isRecord(picked)) return bindFail("source", at, "array of rows or record", picked);
    let rows: readonly unknown[] = Array.isArray(picked) ? picked : [picked];

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      if ((step.part ?? only) !== part.name) continue;
      if (options.runStep === undefined) return bindFail("step", ["steps", i], "step runner in the options", undefined);
      const ran = options.runStep(step, rows, { state: options.state ?? {}, part: part.name });
      if (ran.tag === "err") return err({ stage: "step", path: ["steps", i], expected: "rows from the step runner", found: kindOf(ran.error), cause: ran.error });
      if (!Array.isArray(ran.value)) return bindFail("step", ["steps", i], "rows from the step runner", ran.value);
      rows = ran.value;
      if (rows.length > step.limit) {
        cuts.push({ step: i, part: part.name, limit: step.limit, total: rows.length });
        rows = rows.slice(0, step.limit);
      }
    }

    const fields = Object.entries(partMap.fields);
    const paths = Object.entries(partMap.paths ?? {});
    const keep = part.fields.length === 0 && fields.length === 0 && paths.length === 0;
    const mapped: unknown[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!isRecord(row)) return bindFail("source", [...at, i], "record", row);
      if (keep) {
        mapped.push(row);
        continue;
      }
      const entries: [string, unknown][] = [];
      for (const [name, sourceField] of fields) {
        const value = fieldOf(row, sourceField);
        if (value !== undefined) entries.push([name, value]);
      }
      for (const [name, pointer] of paths) {
        const value = readPointer(row, pointer);
        if (value !== undefined) entries.push([name, value]);
      }
      // `Object.fromEntries` makes an own field also for the key `__proto__`.
      mapped.push(Object.fromEntries(entries));
    }
    parts.push([part.name, mapped]);
  }

  // `Object.fromEntries` makes an own field for each key.
  const result = checkShape(shape, Object.fromEntries(parts));
  if (result.tag === "ok") return ok({ shape, data: result.value, cuts });
  const [partName, , fieldName] = result.error.path;
  const partMap = typeof partName === "string" ? fieldOf(binding.map, partName) : undefined;
  const sourceField = typeof fieldName === "string" ? (fieldOf(fieldOf(partMap, "fields"), fieldName) ?? fieldOf(fieldOf(partMap, "paths"), fieldName)) : undefined;
  return err({ ...result.error, stage: "shape", ...(typeof sourceField === "string" ? { sourceField } : {}) });
}

/**
 * This function gives the data of the shape of a binding from the output of its source. It does these steps in order:
 *
 * 1. It checks the binding (`checkBinding`).
 * 2. It finds the rows of each mapped part: the output, or its field `from`. An array is the rows. A record is one row.
 * 3. It runs the steps of the part with `options.runStep`, and cuts the rows of each step to its limit.
 * 4. It maps each row: each field of the part gets the value of its source field, or the value at its path.
 * 5. It checks the data against the shape (`checkShape`).
 *
 * An error of the last step names the path in the data of the shape and the source field or path of the bad value. The index
 * of a row is its index after the steps. The function does not read the source: `bindOnce` and `bindLive` do.
 */
export function bindRows(binding: Binding, output: unknown, options: BindOptions = {}): Result<Bound, BindError> {
  const shapes = options.shapes ?? SHAPES;
  const checked = checkBinding(binding, shapes);
  if (checked.tag === "err") return err({ ...checked.error, stage: "binding" });
  return bindChecked(checked.value, shapeById(checked.value.shape, shapes)!, output, options);
}

const STAGE_TEXT: Readonly<Record<BindStage, string>> = { binding: "binding ", args: "binding ", step: "binding ", source: "source output ", shape: "" };

/**
 * This function gives the text of a bind error for a person. An error of the shape names the source field, for example
 * `$.points[3].value (source field "cost"): expected number, found string`. The text of another stage starts with the
 * document of its path: `binding` or `source output`.
 */
export function bindErrorText(error: BindError): string {
  const field = error.sourceField === undefined ? "" : ` (source field ${JSON.stringify(error.sourceField)})`;
  const cause = typeof error.cause === "string" ? `: ${error.cause}` : "";
  return `${STAGE_TEXT[error.stage]}${pathText(error.path)}${field}: expected ${error.expected}, found ${error.found}${cause}`;
}

/** A field of the rows of a source, for `proposeBindings`. */
export interface SourceField {
  /** The name of the field in each row. A field with a `path` has a name of your choice. */
  readonly name: string;
  /**
   * The path of a nested field in each row, as a JSON Pointer with one step or more, for example `/cost/usd`. A
   * proposal puts it into the `paths` of the map. The choices of a proposal hold the name. A field with a bad path fills
   * no field.
   */
  readonly path?: string;
  /** The kind of the value. */
  readonly kind: FieldKind;
  /** A hint: what a viewer does with the field. */
  readonly role?: FieldRole;
  /** A row can leave out an optional field. It fills only an optional field of a shape. */
  readonly optional?: boolean;
}

/** A hint of the count of the rows of a list: `one` row, or `many` rows (two or more). */
export type RowCount = "one" | "many";

/** A list of rows of a source, for `proposeBindings`: the key of the rows, a hint of their count and their fields. */
export interface SourceList {
  /**
   * The key of the rows in the output of the source. With no `from`, the output is the rows. A proposal puts it in the
   * map of the part. A list whose `from` is not a text with a character other than a space gives no proposal.
   */
  readonly from?: string;
  /**
   * A hint of the count of the rows. With `one`, the list fills only a part that accepts one row. With `many`, the list
   * fills only a part that accepts two rows or more. With no hint, the list fills a part of each count.
   */
  readonly rows?: RowCount;
  /** The fields of each row. */
  readonly fields: readonly SourceField[];
}

/** The schema of a source, for `proposeBindings`: the lists of rows in its output. */
export interface SourceSchema {
  /** The lists. Two parts of one proposal take two lists with a different `from`. */
  readonly lists: readonly SourceList[];
}

/**
 * The description of a source that `proposeBindings` reads: the fields of one list of rows, one list, or a schema with
 * one or more lists.
 */
export type SourceDescription = readonly SourceField[] | SourceList | SourceSchema;

/** A proposal of `proposeBindings`: a shape that the fields of a source can fill, and the map that fills it. */
export interface BindingProposal {
  /** The id of the shape. */
  readonly shape: string;
  /** The name of the first required part that the map fills. */
  readonly part: string;
  /**
   * The fit of the map. A field with the same name counts 4, with the same role 2 and with the same kind 1. The fit of
   * a map of two parts or more is the sum of the fits of its parts.
   */
  readonly score: number;
  /** The map of a binding of the shape. A binding is this map with the shape and a source. */
  readonly map: Readonly<Record<string, PartMap>>;
  /** For each field of the part `part`, the names of the source fields that fit, the best first. */
  readonly choices: Readonly<Record<string, readonly string[]>>;
  /** For each part of the map, the choices of each field of the part, as in `choices`. */
  readonly partChoices: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
}

/** The proposal of one part from one list: its fit, the names and the paths of the filled fields, and the choices. */
interface PartProposal {
  readonly score: number;
  readonly map: PartMap;
  readonly choices: Readonly<Record<string, readonly string[]>>;
}

/** This function tells if each value of the kind of a source field is a value of the kind of a field of a shape. */
function kindFits(s: SourceField, kind: FieldKind): boolean {
  if (s.kind === kind) return true;
  if (kind === "key") return s.kind === "text" || s.kind === "number";
  // A number is a time only when the source says so, because most numbers are not milliseconds.
  return kind === "time" && s.kind === "number" && s.role === "time";
}

const fits = (s: SourceField, f: ShapeField): boolean => (f.optional === true || s.optional !== true) && kindFits(s, f.kind);
const pairScore = (s: SourceField, f: ShapeField): number => (s.name === f.name ? 4 : 0) + (s.role === f.role ? 2 : 0) + (s.kind === f.kind ? 1 : 0);

/** This function tells if a part accepts the count of rows of a hint. With no hint, each count fits. */
function rowsFit(count: RowCount | undefined, part: ShapePart): boolean {
  if (count === undefined) return true;
  const max = part.maxRows ?? Number.POSITIVE_INFINITY;
  return count === "one" ? (part.minRows ?? 0) <= 1 && max >= 1 : max >= 2;
}

/** This function gives the proposal of one part, or `undefined` when the source fields cannot fill each required field. */
function proposePart(part: ShapePart, fields: readonly SourceField[]): PartProposal | undefined {
  const holder = new Map<SourceField, ShapeField>();
  const taken = new Map<string, SourceField>();
  const give = (f: ShapeField, s: SourceField): void => {
    holder.set(s, f);
    taken.set(f.name, s);
  };
  const take = (f: ShapeField, test: (s: SourceField) => boolean): void => {
    if (taken.has(f.name)) return;
    const found = fields.find((s) => !holder.has(s) && fits(s, f) && test(s));
    if (found !== undefined) give(f, found);
  };
  // A source field fills one field of the part. The same name comes first, then the same role, then a required field.
  // A role names one optional field only when no other field of the part has it: a second measure is not a low end.
  const soleRole = (f: ShapeField): boolean => part.fields.every((other) => other === f || other.role !== f.role);
  const byNameAndRole = (): void => {
    for (const f of part.fields) take(f, (s) => s.name === f.name);
    for (const f of part.fields) if (!f.optional || soleRole(f)) take(f, (s) => s.role === f.role);
  };
  byNameAndRole();
  for (const f of part.fields) if (!f.optional) take(f, () => true);

  // A required field with no source field takes the source field of another field. That field takes a free source
  // field, or the source field of a third field (an augmenting path). An optional field gives up its source field last.
  const move = (f: ShapeField, seen: Set<SourceField>): boolean => {
    const free = fields.find((s) => !holder.has(s) && fits(s, f));
    if (free !== undefined) {
      give(f, free);
      return true;
    }
    for (const dropOptional of [false, true]) {
      for (const s of fields) {
        // No source field that fits is free here, so each one has a field.
        if (seen.has(s) || !fits(s, f)) continue;
        const other = holder.get(s)!;
        if ((other.optional === true) !== dropOptional) continue;
        seen.add(s);
        if (dropOptional) taken.delete(other.name);
        else if (!move(other, seen)) continue;
        give(f, s);
        return true;
      }
    }
    return false;
  };
  for (const f of part.fields) {
    if (!f.optional && !taken.has(f.name) && !move(f, new Set())) return undefined;
  }
  byNameAndRole();

  const filled = part.fields.filter((f) => taken.has(f.name));
  const pairs = filled.map((f) => [f.name, taken.get(f.name)!] as const);
  const named = pairs.filter(([, s]) => s.path === undefined);
  const nested = pairs.filter((pair): pair is readonly [string, SourceField & { readonly path: string }] => pair[1].path !== undefined);
  return {
    score: filled.reduce((sum, f) => sum + pairScore(taken.get(f.name)!, f), 0),
    map: { fields: Object.fromEntries(named.map(([name, s]) => [name, s.name])), ...(nested.length === 0 ? {} : { paths: Object.fromEntries(nested.map(([name, s]) => [name, s.path])) }) },
    choices: Object.fromEntries(
      part.fields.map((f) => [
        f.name,
        fields
          .filter((s) => fits(s, f))
          .map((s, at) => ({ s, at }))
          .sort((a, b) => pairScore(b.s, f) - pairScore(a.s, f) || a.at - b.at)
          .map(({ s }) => s.name),
      ]),
    ),
  };
}

/** The list that fills one part of a proposal, and the proposal of the part from that list. */
interface PartPick {
  readonly part: ShapePart;
  readonly list: SourceList;
  readonly proposal: PartProposal;
}

/**
 * This function gives the proposal of one shape, or `undefined`. Each required part takes a list, and an optional part
 * takes a list only when its fit is above 0. Two parts take two lists with a different `from`. The function gives the
 * map with the highest fit. Of two maps with the same fit, it gives the one with the earlier lists.
 */
function proposeShape(shape: Shape, lists: readonly SourceList[]): BindingProposal | undefined {
  if (shape.schema !== undefined || shape.parts.every((part) => part.optional) || unsafeNameOf(shape) !== undefined) return undefined;
  const byPart = shape.parts.map((part) => lists.map((list) => (rowsFit(list.rows, part) ? proposePart(part, list.fields) : undefined)));
  let best: { readonly score: number; readonly picks: readonly PartPick[] } | undefined;
  const picks: PartPick[] = [];
  const search = (at: number, score: number): void => {
    if (at === shape.parts.length) {
      if (best === undefined || score > best.score) best = { score, picks: [...picks] };
      return;
    }
    const part = shape.parts[at]!;
    if (part.optional) search(at + 1, score);
    lists.forEach((list, index) => {
      const proposal = byPart[at]![index];
      if (proposal === undefined || picks.some((pick) => pick.list.from === list.from)) return;
      picks.push({ part, list, proposal });
      search(at + 1, score + proposal.score);
      picks.pop();
    });
  };
  search(0, 0);
  if (best === undefined) return undefined;
  const found: { readonly score: number; readonly picks: readonly PartPick[] } = best;
  const first = found.picks.find((pick) => !pick.part.optional)!;
  return {
    shape: shape.id,
    part: first.part.name,
    score: found.score,
    // `unsafeNameOf` refused each unsafe name of a part, so each key of the map is a safe key.
    map: Object.fromEntries(found.picks.map(({ part, list, proposal }) => [part.name, list.from === undefined ? proposal.map : { from: list.from, ...proposal.map }])),
    choices: first.proposal.choices,
    partChoices: Object.fromEntries(found.picks.map(({ part, proposal }) => [part.name, proposal.choices])),
  };
}

/** This function gives the lists of a description of a source. It leaves out a list with a bad `from` and a field with a bad path. */
function listsOf(source: SourceDescription): readonly SourceList[] {
  const lists: readonly SourceList[] = isFieldList(source) ? [{ fields: source }] : "lists" in source ? source.lists : [source];
  const good = (field: SourceField): boolean => field.path === undefined || isRowPath(field.path);
  return lists.filter((list) => list.from === undefined || isName(list.from)).map((list) => (list.fields.every(good) ? list : { ...list, fields: list.fields.filter(good) }));
}

const isFieldList = (source: SourceDescription): source is readonly SourceField[] => Array.isArray(source);

/**
 * This function proposes the bindings that are possible for a source, from the fields of its rows. The source is the
 * fields of one list of rows, one list (`SourceList`) or a schema with more lists (`SourceSchema`). The function gives
 * each shape whose required parts the lists can fill, with the map and the other choices of each field. The best fit
 * comes first, and shapes with the same fit keep the order of `shapes`.
 *
 * - A source field fits a field of a shape of the same kind. A text or a number also fits a `key`. A number with the
 *   role `time` also fits a `time`.
 * - A source field fills one field. The field with the same name gets it first, then a field with the same role.
 * - An optional field of a shape gets a source field only by its name, or by its role when no other field of the part
 *   has that role.
 * - The function finds a map when one is possible: a required field can take the source field of another field.
 * - A source field with a `path` goes into the `paths` of the map. Each other field goes into its `fields`.
 * - A list with the hint `one` fills only a part that accepts one row. A list with the hint `many` fills only a part
 *   that accepts two rows or more.
 * - Each part takes a different list. A shape with two required parts needs two lists, for example the nodes and the
 *   edges of a graph. An optional part takes a list when the fit of the part is above 0.
 * - The function gives one proposal for each shape: the map with the highest fit.
 * - The function does not propose a shape with a `schema`, for example `board`. The description of a source does not tell
 *   the form of a nested value. A person or a program can write such a binding.
 * - `checkBinding` refuses a shape with a part or a field of the name `__proto__`, `constructor` or `prototype`, so the
 *   function does not propose it.
 */
export function proposeBindings(source: SourceDescription, shapes: readonly Shape[] = SHAPES): BindingProposal[] {
  const lists = listsOf(source);
  const proposals: (BindingProposal & { readonly at: number })[] = [];
  shapes.forEach((shape, at) => {
    const proposal = proposeShape(shape, lists);
    if (proposal !== undefined) proposals.push({ ...proposal, at });
  });
  return proposals.sort((a, b) => b.score - a.score || a.at - b.at).map(({ at: _at, ...proposal }) => proposal);
}

/** A read of a source: its kind, its name and its arguments with the value of each reference. */
export interface SourceRequest {
  /** The kind of the source. */
  readonly kind: string;
  /** The name of the source in its kind. */
  readonly name: string;
  /** The arguments. Each reference has its value. */
  readonly args: Fields;
}

/** The adapter of one kind of source. The host writes it. */
export interface SourceAdapter {
  /** This function reads the source one time. It gives the output, or a promise of the output. */
  readonly read: (request: SourceRequest) => unknown;
  /**
   * This function follows the source. It calls `emit` with the output at the start and after each change, and `fail`
   * when the source fails. It gives the function that stops it.
   */
  readonly subscribe?: (request: SourceRequest, emit: (output: unknown) => void, fail: (cause: unknown) => void) => () => void;
}

/** The adapters of a host, by the kind of source. */
export type SourceAdapters = Readonly<Record<string, SourceAdapter>>;

interface OpenSource {
  readonly binding: Binding;
  readonly shape: Shape;
  readonly adapter: SourceAdapter;
  readonly request: SourceRequest;
}

const failedRead = (cause: unknown): Result<never, BindError> => err({ stage: "source", path: [], expected: "output of the source", found: kindOf(cause), cause });

/** This function checks a binding, finds the adapter of its source and gives the arguments their values. */
function openSource(binding: Binding, adapters: SourceAdapters, options: BindOptions): Result<OpenSource, BindError> {
  const shapes = options.shapes ?? SHAPES;
  const checked = checkBinding(binding, shapes);
  if (checked.tag === "err") return err({ ...checked.error, stage: "binding" });
  const { source } = checked.value;
  const adapter = fieldOf(adapters, source.kind) as SourceAdapter | undefined;
  if (adapter === undefined) return bindFail("binding", ["source", "kind"], `kind with an adapter: ${Object.keys(adapters).join(", ")}`, source.kind);
  const args = readArgs(source.args, ["source", "args"], options);
  if (args.tag === "err") return err({ ...args.error, stage: "args" });
  return ok({ binding: checked.value, shape: shapeById(checked.value.shape, shapes)!, adapter, request: { kind: source.kind, name: source.name, args: args.value } });
}

/**
 * This function reads the source of a binding one time, and gives the data of its shape (`bindRows`). The adapter of
 * the kind of the source does the read, with the arguments of the source and the value of each reference. A read that
 * throws or rejects gives an error of the stage `source`, with the thrown value in `cause`.
 */
export async function bindOnce(binding: Binding, adapters: SourceAdapters, options: BindOptions = {}): Promise<Result<Bound, BindError>> {
  const opened = openSource(binding, adapters, options);
  if (opened.tag === "err") return opened;
  let output: unknown;
  try {
    output = await opened.value.adapter.read(opened.value.request);
  } catch (cause) {
    return failedRead(cause);
  }
  return bindChecked(opened.value.binding, opened.value.shape, output, options);
}

/**
 * This function follows the source of a binding. It calls `onResult` with the data of the shape for each output that
 * the adapter emits, so a viewer draws each change. It gives the function that stops the follow: after the stop,
 * `onResult` gets no call.
 *
 * An adapter with no `subscribe` gives one result, from one read. A binding that does not open gives one error. The
 * arguments and the state are the values at the start: start the follow again after a change of the state.
 */
export function bindLive(binding: Binding, adapters: SourceAdapters, options: BindOptions, onResult: (result: Result<Bound, BindError>) => void): () => void {
  const opened = openSource(binding, adapters, options);
  if (opened.tag === "err") {
    onResult(opened);
    return () => {};
  }
  const { adapter, request, shape } = opened.value;
  let live = true;
  const emit = (output: unknown): void => {
    if (live) onResult(bindChecked(opened.value.binding, shape, output, options));
  };
  const failed = (cause: unknown): void => {
    if (live) onResult(failedRead(cause));
  };
  let stop = (): void => {};
  try {
    if (adapter.subscribe !== undefined) stop = adapter.subscribe(request, emit, failed);
    else void Promise.resolve(adapter.read(request)).then(emit, failed);
  } catch (cause) {
    failed(cause);
  }
  return () => {
    live = false;
    stop();
  };
}
