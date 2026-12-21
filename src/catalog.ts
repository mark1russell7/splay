/**
 * The catalog of view components: a list of component records, as data. Pages and replies pick a component from it.
 * A record names its data shapes, the JSON Schema of its props, its events, its module and its fit words. A record
 * holds no function: the module address names the live component. The type `Mount` is the contract of that component.
 *
 * `checkRecord` and `checkCatalog` check records. `list`, `describe`, `rank` and `validate` read a catalog.
 * `resolveMajor` applies the rule of an older major. These functions do no I/O. `wordsOf` gives the words of a
 * component for a search. Its only I/O is the load function of the host.
 *
 * This entry has one dependency, `@mark1russell7/optional`. Its entry `/schema` checks each JSON Schema. The root entry
 * keeps no dependency.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { isPlainObject, kindOf, type Fields, type Path } from "@mark1russell7/optional/read";
import { pointerText, schemaChecker, type JsonSchema, type SchemaChecker } from "@mark1russell7/optional/schema";
import { isUnsafeName } from "./names.js";
import { SHAPES, checkShape, shapeById, shapeErrorText, type Shape } from "./shapes.js";

export type { JsonSchema } from "@mark1russell7/optional/schema";
export type {
  Mount,
  MountAttributes,
  MountCounter,
  MountHistogram,
  MountInput,
  MountLogger,
  MountMeter,
  MountMetricOptions,
  MountSpan,
  MountTelemetry,
  MountTracer,
  Mounted,
} from "./mount.js";

/** The kind of a view. It tells the readers of the catalog how the component shows its data. */
export type ViewKind = "chart" | "table" | "diagram" | "cards" | "sequence" | "figures" | "text" | "frame";

/** The kinds of view, in the order of the documentation. */
export const VIEW_KINDS: readonly ViewKind[] = ["chart", "table", "diagram", "cards", "sequence", "figures", "text", "frame"];

/** A shape that a component accepts, with the smallest and the largest count of rows of the first part of the shape. */
export interface Accept {
  /** The id of a shape of the registry, for example `time-series`. */
  readonly shape: string;
  /** The smallest count of rows of the first part. The default is no limit. */
  readonly min?: number;
  /** The largest count of rows of the first part. The default is no limit. */
  readonly max?: number;
}

/** An event that a component emits. A component emits events. It does not call a procedure itself. */
export interface ActionOut {
  /** The name of the event, for example `pick`. */
  readonly event: string;
  /** The JSON Schema of the payload of the event. */
  readonly payload: JsonSchema;
  /** One sentence about the event, for a person. */
  readonly says: string;
}

/** The address of a module: a path of the site under `/shared/`, and the name of the export of the mount function. */
export interface ModuleAddress {
  /** The path of the module. It starts with `/shared/`. It has no `.` or `..` segment, no query and no origin. */
  readonly href: string;
  /** The name of the export of the module. */
  readonly export: string;
}

/**
 * The function of the field `text` of a record: it gives the words of a component for a search. It is pure, and it
 * needs no DOM, so a host can start it in Node.js with no browser.
 */
export type TextFunction<Props = unknown, Rows = unknown> = (props: Props | null | undefined, rows: Rows | null | undefined) => readonly string[];

/** A list of fit words and its weight. A list matches a question when the question has one of its words. */
export interface Fit {
  /** The words, in lower case. */
  readonly words: readonly string[];
  /** The points that a matching list adds to the score. It is more than 0. */
  readonly weight: number;
}

/** A sample input of a component: props and rows that `validate` accepts. */
export interface Fixture {
  /** The props. */
  readonly props?: unknown;
  /** The rows: the data of a shape that the component accepts. */
  readonly rows?: unknown;
}

/** A bad input of a component: `validate` gives a problem at the JSON Pointer `field`. */
export interface Misfit extends Fixture {
  /** The JSON Pointer of the bad field, for example `/rows/points/1/value` or `/props/slots`. */
  readonly field: string;
}

/** The module and the props schema of an older major of a component, which the catalog keeps for the blocks that name it. */
export interface OlderMajor {
  /** The major version. It is smaller than the major of the record. */
  readonly major: number;
  /** The module of that major. */
  readonly module: ModuleAddress;
  /** The JSON Schema of the props of that major. */
  readonly props: JsonSchema;
}

/**
 * One step of a migration of props: an operation of JSON Patch (RFC 6902). A step on an absent path does nothing.
 * The props of an older block can leave out an option.
 */
export type MigrationStep =
  | { readonly op: "add"; readonly path: string; readonly value: unknown }
  | { readonly op: "remove"; readonly path: string }
  | { readonly op: "move"; readonly from: string; readonly path: string };

/** A migration of the props of an older major to the props of the major of the record, as data. */
export interface Migration {
  /** The older major. */
  readonly from: number;
  /** The steps, in their order. */
  readonly steps: readonly MigrationStep[];
}

/** A component record, version 1. It is plain data: it has no function. */
export interface ComponentRecord {
  /** The id: lower case words with hyphens, with dots between groups, for example `chart.time-series`. */
  readonly id: string;
  /** The SemVer of the record. A breaking change of the props raises the MAJOR. */
  readonly version: string;
  /** The kind of the view. */
  readonly kind: ViewKind;
  /** The places where the readers list the component, for example `reply` or `page`. The host names its places. */
  readonly places: readonly string[];
  /** The name on a chip, for example `Timeline`. */
  readonly title: string;
  /** One line about the component, for a person. */
  readonly hint: string;
  /** The icon: SVG path data. */
  readonly icon: readonly string[];
  /** The layer of the component in the catalog, for example `chart` or `reply`. */
  readonly layer: string;
  /** The order of the component in a list. A smaller order comes first. */
  readonly order: number;
  /** The shapes of the data. An empty list is a component with no data. */
  readonly accepts: readonly Accept[];
  /** The JSON Schema (draft 2020-12) of the props. */
  readonly props: JsonSchema;
  /** The events that the component emits. */
  readonly actions: readonly ActionOut[];
  /** The live component. */
  readonly module: ModuleAddress;
  /** The address of the `TextFunction` of the component. A record with no such field gives no words. */
  readonly text?: ModuleAddress;
  /** The fit words and their weights. */
  readonly fits: readonly Fit[];
  /** The field and the step of a reply. Only a record with the place `reply` has it. */
  readonly reply?: { readonly field: string; readonly step: string };
  /** One sample input. `validate` accepts it. */
  readonly preview: Fixture;
  /** The fixtures of the generic test. */
  readonly tests: { readonly fit: readonly Fixture[]; readonly misfit: readonly Misfit[] };
  /** The older majors that the catalog keeps, each with its module. */
  readonly majors?: readonly OlderMajor[];
  /** The migrations of the props of older majors. */
  readonly migrations?: readonly Migration[];
}

/** A catalog: a list of component records. */
export type Catalog = readonly ComponentRecord[];

/** A problem: the JSON Pointer (RFC 6901) of the bad field, and the problem in words. */
export interface CatalogProblem {
  /** The JSON Pointer of the bad field. An empty text is the root. */
  readonly pointer: string;
  /** The problem, in words. */
  readonly words: string;
}

const problem = (path: Path, words: string): CatalogProblem => ({ pointer: pointerText(path), words });

const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const NAME = /^[a-z][a-z0-9-]*$/;
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const PATH_DATA = /^\s*[Mm][\s\d.,eE+\-MmLlHhVvCcSsQqTtAaZz]*$/;
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/;
const HREF_SEGMENT = /^[A-Za-z0-9._@~+-]+$/;
const POINTER = /^(\/([^~/]|~[01])*)*$/;

const RECORD_KEYS: ReadonlySet<string> = new Set([
  "id",
  "version",
  "kind",
  "places",
  "title",
  "hint",
  "icon",
  "layer",
  "order",
  "accepts",
  "props",
  "actions",
  "module",
  "text",
  "fits",
  "reply",
  "preview",
  "tests",
  "majors",
  "migrations",
]);

/** The result of `schemaChecker` for each schema object. A record is data that does not change, so one read is enough. */
const checkers = new WeakMap<object, ReturnType<typeof schemaChecker>>();

/** This function gives the checker of a JSON Schema, or the problems of the schema at `path`. */
function checkerOf(schema: unknown, path: Path): Result<SchemaChecker, readonly CatalogProblem[]> {
  const key = typeof schema === "object" && schema !== null ? schema : undefined;
  let made = key === undefined ? undefined : checkers.get(key);
  if (made === undefined) {
    made = schemaChecker(schema);
    if (key !== undefined) checkers.set(key, made);
  }
  return made.tag === "ok" ? ok(made.value) : err(made.error.map((p) => ({ pointer: pointerText(path) + p.pointer, words: `JSON Schema: ${p.problem}` })));
}

/** This function finds each value that JSON cannot hold: a function, a symbol, a bigint, a cycle, a class instance. */
function nonData(value: unknown, path: Path, stack: Set<object>, out: CatalogProblem[]): void {
  switch (typeof value) {
    case "function":
      out.push(problem(path, "a function: a record holds only data"));
      return;
    case "symbol":
    case "bigint":
    case "undefined":
      out.push(problem(path, `a ${typeof value}: a record holds only JSON data`));
      return;
    case "number":
      if (!Number.isFinite(value)) out.push(problem(path, "a number that is not finite: a record holds only JSON data"));
      return;
    case "string":
    case "boolean":
      return;
  }
  if (value === null) return;
  const object = value as object;
  if (stack.has(object)) {
    out.push(problem(path, "a cycle: a record holds only JSON data"));
    return;
  }
  stack.add(object);
  if (Array.isArray(object)) {
    object.forEach((item: unknown, i) => nonData(item, [...path, i], stack, out));
  } else if (isPlainObject(object)) {
    if (Object.getOwnPropertySymbols(object).length > 0) out.push(problem(path, "a symbol key: a record holds only JSON data"));
    for (const key of Object.keys(object)) {
      const descriptor = Object.getOwnPropertyDescriptor(object, key);
      if (descriptor !== undefined && (descriptor.get !== undefined || descriptor.set !== undefined)) {
        out.push(problem([...path, key], "an accessor: a record holds only data"));
        continue;
      }
      const item: unknown = descriptor?.value;
      // An absent optional field can be `undefined` in an object literal. JSON leaves it out.
      if (item !== undefined) nonData(item, [...path, key], stack, out);
    }
  } else {
    out.push(problem(path, "an object that is not a plain record or an array: a record holds only JSON data"));
  }
  stack.delete(object);
}

const own = (record: Fields, key: string): unknown => (Object.hasOwn(record, key) ? record[key] : undefined);

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** This function checks a module address at `path`. */
function checkModule(value: unknown, path: Path, out: CatalogProblem[]): void {
  if (!isPlainObject(value)) {
    out.push(problem(path, `expected a module address { href, export }, found ${kindOf(value)}`));
    return;
  }
  const href = own(value, "href");
  const segments = typeof href === "string" && href.startsWith("/shared/") ? href.slice("/shared/".length).split("/") : undefined;
  if (segments === undefined || !segments.every((s) => HREF_SEGMENT.test(s) && s !== "." && s !== "..")) {
    out.push(problem([...path, "href"], "expected a path under /shared/ with no . or .. segment, no query and no origin"));
  }
  if (typeof own(value, "export") !== "string" || !EXPORT_NAME.test(own(value, "export") as string)) {
    out.push(problem([...path, "export"], "expected the name of an export"));
  }
  for (const key of Object.keys(value)) {
    if (key !== "href" && key !== "export") out.push(problem([...path, key], "a field that a module address does not have"));
  }
}

/** This function checks a JSON Pointer of a migration at `path`. */
function checkPointer(value: unknown, path: Path, out: CatalogProblem[]): void {
  if (typeof value !== "string" || !POINTER.test(value) || value === "") {
    out.push(problem(path, "expected a JSON Pointer of a field, for example /title"));
    return;
  }
  if (pointerSegments(value).some(isUnsafeName)) out.push(problem(path, "expected a pointer with no segment __proto__, constructor or prototype"));
}

/** This function gives the segments of a JSON Pointer. */
function pointerSegments(pointer: string): string[] {
  return pointer
    .split("/")
    .slice(1)
    .map((s) => s.replaceAll("~1", "/").replaceAll("~0", "~"));
}

/** This function gives the major of a SemVer text. */
const majorOf = (version: string): number => Number(version.split(".")[0]);

/** This function checks a list at `path` and calls `each` for each item. */
function checkList(value: unknown, path: Path, words: string, out: CatalogProblem[], each: (item: unknown, at: Path) => void): void {
  if (!Array.isArray(value)) {
    out.push(problem(path, `expected ${words}, found ${kindOf(value)}`));
    return;
  }
  value.forEach((item: unknown, i) => each(item, [...path, i]));
}

/** This function checks the field `key` of a record: an id of lower case words with hyphens. */
function checkName(record: Fields, key: string, path: Path, out: CatalogProblem[]): void {
  const value = own(record, key);
  if (typeof value !== "string" || !NAME.test(value)) out.push(problem([...path, key], "expected lower case words with hyphens"));
}

/** This function checks the fields of a record: the rules of version 1, field by field. */
function checkFields(record: Fields, shapes: readonly Shape[], out: CatalogProblem[]): void {
  for (const key of Object.keys(record)) {
    if (RECORD_KEYS.has(key)) continue;
    out.push(problem([key], key === "static" ? "the field static is not in version 1 of the record" : "a field that version 1 of the record does not have"));
  }
  const id = own(record, "id");
  if (typeof id !== "string" || !ID.test(id)) out.push(problem(["id"], "expected lower case words with hyphens, with dots between groups"));
  const version = own(record, "version");
  if (typeof version !== "string" || !SEMVER.test(version)) out.push(problem(["version"], "expected a SemVer version, for example 1.0.0"));
  if (!VIEW_KINDS.includes(own(record, "kind") as ViewKind)) out.push(problem(["kind"], `expected one of ${VIEW_KINDS.join(", ")}`));
  const places = own(record, "places");
  checkList(places, ["places"], "a list of places", out, (place, at) => {
    if (typeof place !== "string" || !NAME.test(place)) out.push(problem(at, "expected a place: lower case words with hyphens"));
  });
  if (Array.isArray(places) && places.length === 0) out.push(problem(["places"], "expected one place or more"));
  if (Array.isArray(places) && new Set(places).size !== places.length) out.push(problem(["places"], "expected places with no duplicate"));
  for (const key of ["title", "hint"]) {
    if (!isText(own(record, key))) out.push(problem([key], "expected a text"));
  }
  checkList(own(record, "icon"), ["icon"], "a list of SVG path data", out, (d, at) => {
    if (typeof d !== "string" || !PATH_DATA.test(d)) out.push(problem(at, "expected SVG path data that starts with M"));
  });
  checkName(record, "layer", [], out);
  const order = own(record, "order");
  if (typeof order !== "number" || !Number.isFinite(order)) out.push(problem(["order"], "expected a finite number"));

  const seenShapes = new Set<string>();
  checkList(own(record, "accepts"), ["accepts"], "a list of accepted shapes", out, (accept, at) => {
    if (!isPlainObject(accept)) {
      out.push(problem(at, `expected { shape, min?, max? }, found ${kindOf(accept)}`));
      return;
    }
    const shape = own(accept, "shape");
    if (typeof shape !== "string" || shapeById(shape, shapes) === undefined) out.push(problem([...at, "shape"], "expected the id of a shape of the registry"));
    else if (seenShapes.has(shape)) out.push(problem([...at, "shape"], `expected each shape one time: ${shape} is in the list two times`));
    else seenShapes.add(shape);
    const min = own(accept, "min");
    const max = own(accept, "max");
    if (min !== undefined && !(Number.isInteger(min) && (min as number) >= 0)) out.push(problem([...at, "min"], "expected an integer of 0 or more"));
    if (max !== undefined && !(Number.isInteger(max) && (max as number) >= Math.max(1, typeof min === "number" ? min : 0))) {
      out.push(problem([...at, "max"], "expected an integer of 1 or more, not smaller than min"));
    }
    for (const key of Object.keys(accept)) {
      if (key !== "shape" && key !== "min" && key !== "max") out.push(problem([...at, key], "a field that an accepted shape does not have"));
    }
  });

  const props = own(record, "props");
  const schema = checkerOf(props, ["props"]);
  if (schema.tag === "err") out.push(...schema.error);

  const events = new Set<string>();
  checkList(own(record, "actions"), ["actions"], "a list of events", out, (action, at) => {
    if (!isPlainObject(action)) {
      out.push(problem(at, `expected { event, payload, says }, found ${kindOf(action)}`));
      return;
    }
    const event = own(action, "event");
    if (typeof event !== "string" || !NAME.test(event) || events.has(event)) out.push(problem([...at, "event"], "expected a unique event name: lower case words with hyphens"));
    else events.add(event);
    const payload = checkerOf(own(action, "payload"), [...at, "payload"]);
    if (payload.tag === "err") out.push(...payload.error);
    if (!isText(own(action, "says"))) out.push(problem([...at, "says"], "expected a text"));
  });

  checkModule(own(record, "module"), ["module"], out);
  const text = own(record, "text");
  if (text !== undefined) checkModule(text, ["text"], out);

  checkList(own(record, "fits"), ["fits"], "a list of fit word lists", out, (fit, at) => {
    if (!isPlainObject(fit)) {
      out.push(problem(at, `expected { words, weight }, found ${kindOf(fit)}`));
      return;
    }
    const words = own(fit, "words");
    if (!Array.isArray(words) || words.length === 0) out.push(problem([...at, "words"], "expected a list of one word or more"));
    else {
      words.forEach((word: unknown, i) => {
        if (!isText(word) || word !== word.toLowerCase() || /\s/.test(word)) out.push(problem([...at, "words", i], "expected one word in lower case"));
      });
    }
    const weight = own(fit, "weight");
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) out.push(problem([...at, "weight"], "expected a finite number more than 0"));
  });

  const reply = own(record, "reply");
  if (reply !== undefined) {
    if (!isPlainObject(reply) || !isText(own(reply, "field")) || !isText(own(reply, "step"))) out.push(problem(["reply"], "expected { field, step } with two texts"));
    if (!Array.isArray(places) || !places.includes("reply")) out.push(problem(["reply"], "expected the place reply for a record with a reply"));
  }

  const preview = own(record, "preview");
  if (!isPlainObject(preview)) out.push(problem(["preview"], `expected { props, rows }, found ${kindOf(preview)}`));

  const tests = own(record, "tests");
  if (!isPlainObject(tests)) out.push(problem(["tests"], `expected { fit, misfit }, found ${kindOf(tests)}`));
  else {
    checkList(own(tests, "fit"), ["tests", "fit"], "a list of fixtures", out, (fixture, at) => {
      if (!isPlainObject(fixture)) out.push(problem(at, `expected { props, rows }, found ${kindOf(fixture)}`));
    });
    checkList(own(tests, "misfit"), ["tests", "misfit"], "a list of misfits", out, (misfit, at) => {
      if (!isPlainObject(misfit)) out.push(problem(at, `expected { props, rows, field }, found ${kindOf(misfit)}`));
      else if (typeof own(misfit, "field") !== "string" || !POINTER.test(own(misfit, "field") as string)) out.push(problem([...at, "field"], "expected the JSON Pointer of the bad field"));
    });
  }

  const major = typeof version === "string" && SEMVER.test(version) ? majorOf(version) : undefined;
  const olderMajor = (value: unknown, at: Path, seen: Set<number>): void => {
    if (!Number.isInteger(value) || (value as number) < 0 || (major !== undefined && (value as number) >= major) || seen.has(value as number)) {
      out.push(problem(at, "expected a unique older major: an integer smaller than the major of the version"));
    } else seen.add(value as number);
  };
  const keptMajors = new Set<number>();
  const majors = own(record, "majors");
  if (majors !== undefined) {
    checkList(majors, ["majors"], "a list of older majors", out, (item, at) => {
      if (!isPlainObject(item)) {
        out.push(problem(at, `expected { major, module, props }, found ${kindOf(item)}`));
        return;
      }
      olderMajor(own(item, "major"), [...at, "major"], keptMajors);
      checkModule(own(item, "module"), [...at, "module"], out);
      const older = checkerOf(own(item, "props"), [...at, "props"]);
      if (older.tag === "err") out.push(...older.error);
    });
  }
  const migrated = new Set<number>();
  const migrations = own(record, "migrations");
  if (migrations !== undefined) {
    checkList(migrations, ["migrations"], "a list of migrations", out, (item, at) => {
      if (!isPlainObject(item)) {
        out.push(problem(at, `expected { from, steps }, found ${kindOf(item)}`));
        return;
      }
      olderMajor(own(item, "from"), [...at, "from"], migrated);
      checkList(own(item, "steps"), [...at, "steps"], "a list of steps", out, (step, sat) => {
        const op = isPlainObject(step) ? own(step, "op") : undefined;
        if (!isPlainObject(step) || (op !== "add" && op !== "remove" && op !== "move")) {
          out.push(problem(sat, "expected a step with the op add, remove or move"));
          return;
        }
        checkPointer(own(step, "path"), [...sat, "path"], out);
        if (op === "move") checkPointer(own(step, "from"), [...sat, "from"], out);
        if (op === "add" && !Object.hasOwn(step, "value")) out.push(problem([...sat, "value"], "expected the value of the add"));
      });
    });
  }
}

/**
 * This function checks a component record. The result is the record, or each problem with its JSON Pointer.
 *
 * The check refuses a function, and each other value that JSON cannot hold. It refuses an `href` outside `/shared/`
 * and a shape that is not in the registry. It refuses a bad SemVer version. It refuses a props schema that is not a
 * valid JSON Schema of draft 2020-12. It refuses a field that version 1 does not have, for example `static`. The
 * preview must pass `validate`.
 *
 * @param record - The record, as data.
 * @param shapes - The registry of shapes. The default is `SHAPES`.
 */
export function checkRecord(record: unknown, shapes: readonly Shape[] = SHAPES): Result<ComponentRecord, readonly CatalogProblem[]> {
  const out: CatalogProblem[] = [];
  nonData(record, [], new Set(), out);
  if (out.length > 0) return err(out);
  if (!isPlainObject(record)) return err([problem([], `expected a record, found ${kindOf(record)}`)]);
  checkFields(record, shapes, out);
  if (out.length > 0) return err(out);
  const checked = record as unknown as ComponentRecord;
  const preview = validateRecord(checked, checked.preview.props, checked.preview.rows, shapes);
  if (preview.length > 0) return err(preview.map((p) => ({ pointer: `/preview${p.pointer}`, words: p.words })));
  return ok(checked);
}

/**
 * This function checks a catalog: a list of records. It checks each record, and it refuses two records with one id.
 * Each problem has the JSON Pointer of its field in the list, for example `/2/module/href`.
 *
 * @param catalog - The list of records, as data.
 * @param shapes - The registry of shapes. The default is `SHAPES`.
 */
export function checkCatalog(catalog: unknown, shapes: readonly Shape[] = SHAPES): Result<Catalog, readonly CatalogProblem[]> {
  if (!Array.isArray(catalog)) return err([problem([], `expected a list of records, found ${kindOf(catalog)}`)]);
  const out: CatalogProblem[] = [];
  const ids = new Map<string, number>();
  catalog.forEach((record: unknown, i) => {
    const result = checkRecord(record, shapes);
    if (result.tag === "err") out.push(...result.error.map((p) => ({ pointer: `/${i}${p.pointer}`, words: p.words })));
    const id = isPlainObject(record) ? own(record, "id") : undefined;
    if (typeof id !== "string") return;
    const first = ids.get(id);
    if (first !== undefined) out.push(problem([i, "id"], `expected a unique id: the record ${first} has the id ${id}`));
    else ids.set(id, i);
  });
  return out.length > 0 ? err(out) : ok(catalog as Catalog);
}

/** This function compares two records by the order of the catalog: the field `order`, then the id. */
const byOrder = (a: ComponentRecord, b: ComponentRecord): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The filter of `list`. Each given field must match. */
export interface ListFilter {
  /** A place of the record. */
  readonly place?: string;
  /** The kind of the record. */
  readonly kind?: ViewKind;
  /** A shape that the record accepts. */
  readonly shape?: string;
}

/** This function gives the records that match the filter, in the order of the catalog: the field `order`, then the id. */
export function list(catalog: Catalog, filter: ListFilter = {}): ComponentRecord[] {
  return catalog
    .filter(
      (r) =>
        (filter.place === undefined || r.places.includes(filter.place)) &&
        (filter.kind === undefined || r.kind === filter.kind) &&
        (filter.shape === undefined || r.accepts.some((a) => a.shape === filter.shape)),
    )
    .sort(byOrder);
}

/** The description of a component: the record, its props schema, its module address and its preview. */
export interface ComponentDescription {
  /** The record. */
  readonly record: ComponentRecord;
  /** The JSON Schema of the props. */
  readonly props: JsonSchema;
  /** The module address. */
  readonly module: ModuleAddress;
  /** The preview. */
  readonly preview: Fixture;
}

/** This function gives the description of the component `id`, or `undefined` when the catalog has no such record. */
export function describe(catalog: Catalog, id: string): ComponentDescription | undefined {
  const record = catalog.find((r) => r.id === id);
  return record === undefined ? undefined : { record, props: record.props, module: record.module, preview: record.preview };
}

/** The points of the shape term of `rank`: the data fits a shape that the record accepts. */
export const SHAPE_SCORE: number = 1;

/** The query of `rank`. Give `rows` or `shapes`, or neither. */
export interface RankQuery {
  /** The data. A record is a candidate when the data passes the check of a shape that it accepts, within its counts. */
  readonly rows?: unknown;
  /** The shape ids of the data, in the place of `rows`. A record is a candidate when it accepts one of them. */
  readonly shapes?: readonly string[];
  /** The words of the question. The case of a word does not count. */
  readonly words?: readonly string[];
  /** A place: only the records with this place are candidates. */
  readonly place?: string;
}

/** A ranked component: its id, its score and the reasons of the score. */
export interface Ranked {
  /** The id of the record. */
  readonly id: string;
  /** The score. A larger score comes first. */
  readonly score: number;
  /** The reasons, one line each. */
  readonly reasons: readonly string[];
}

/** This function counts the rows of the first part of checked data. */
function countOf(shape: Shape, data: Fields): number {
  const first = shape.parts[0];
  const rows = first === undefined ? undefined : own(data, first.name);
  return Array.isArray(rows) ? rows.length : 0;
}

/** This function tells if a count is in the limits of an accepted shape. */
const inCount = (accept: Accept, count: number): boolean => count >= (accept.min ?? 0) && count <= (accept.max ?? count);

/**
 * This function ranks the components for a query, the best first. The score has two terms:
 *
 * - The shape term: `SHAPE_SCORE` when the data fits a shape that the record accepts. With `rows` or `shapes`, a
 *   record with no fit is not in the result.
 * - The word term: each fit list with a word of the question adds its weight.
 *
 * Records of an equal score keep the order of the catalog: the field `order`, then the id.
 *
 * @param catalog - The catalog.
 * @param query - The data, or its shapes, and the words.
 * @param shapes - The registry of shapes. The default is `SHAPES`.
 */
export function rank(catalog: Catalog, query: RankQuery = {}, shapes: readonly Shape[] = SHAPES): Ranked[] {
  const words = new Set((query.words ?? []).map((w) => w.toLowerCase()));
  const hasRows = Object.hasOwn(query, "rows") && query.rows !== undefined;
  const checked = new Map<string, number | undefined>();
  const countFor = (id: string): number | undefined => {
    if (!checked.has(id)) {
      const shape = shapeById(id, shapes);
      const result = shape === undefined ? undefined : checkShape(shape, query.rows);
      checked.set(id, shape !== undefined && result !== undefined && result.tag === "ok" ? countOf(shape, result.value) : undefined);
    }
    return checked.get(id);
  };
  const out: { record: ComponentRecord; ranked: Ranked }[] = [];
  for (const record of catalog) {
    if (query.place !== undefined && !record.places.includes(query.place)) continue;
    const reasons: string[] = [];
    let score = 0;
    if (hasRows || query.shapes !== undefined) {
      const fit = record.accepts.find((a) => {
        if (hasRows) {
          const count = countFor(a.shape);
          return count !== undefined && inCount(a, count);
        }
        return query.shapes!.includes(a.shape);
      });
      if (fit === undefined) continue;
      score += SHAPE_SCORE;
      reasons.push(hasRows ? `the rows fit the shape ${fit.shape} (+${SHAPE_SCORE})` : `the data has the shape ${fit.shape} (+${SHAPE_SCORE})`);
    }
    for (const fit of record.fits) {
      const match = fit.words.find((w) => words.has(w));
      if (match === undefined) continue;
      score += fit.weight;
      reasons.push(`the word "${match}" matches a fit list (+${fit.weight})`);
    }
    out.push({ record, ranked: { id: record.id, score, reasons } });
  }
  return out.sort((a, b) => b.ranked.score - a.ranked.score || byOrder(a.record, b.record)).map((x) => x.ranked);
}

/** This function checks props and rows against a record. */
function validateRecord(record: ComponentRecord, props: unknown, rows: unknown, shapes: readonly Shape[]): CatalogProblem[] {
  const out: CatalogProblem[] = [];
  const checker = checkerOf(record.props, ["props"]);
  if (checker.tag === "err") return [...checker.error];
  const result = checker.value(props);
  if (result.tag === "err") {
    for (const e of result.error) out.push({ pointer: `/props${e.pointer}`, words: `${e.keyword}: expected ${e.expected}, found ${e.found}` });
  }
  if (record.accepts.length === 0) {
    if (rows !== undefined && rows !== null) out.push(problem(["rows"], `expected no rows: the component ${record.id} takes no data`));
    return out;
  }
  const misses: CatalogProblem[] = [];
  for (const accept of record.accepts) {
    const shape = shapeById(accept.shape, shapes);
    if (shape === undefined) {
      misses.push(problem(["rows"], `the shape ${accept.shape} is not in the registry`));
      continue;
    }
    const checked = checkShape(shape, rows);
    if (checked.tag === "err") {
      misses.push(problem(["rows", ...checked.error.path], `shape ${shape.id}: ${shapeErrorText(checked.error)}`));
      continue;
    }
    const count = countOf(shape, checked.value);
    if (inCount(accept, count)) return out;
    const limits = accept.max === undefined ? `at least ${accept.min ?? 0}` : `${accept.min ?? 0} to ${accept.max}`;
    misses.push(problem(["rows", shape.parts[0]?.name ?? ""], `shape ${shape.id}: expected ${limits} rows, found ${count}`));
  }
  return [...out, ...misses];
}

/**
 * This function checks props and rows for the component `id`. The props go through the JSON Schema of the record. The
 * rows go through the check of each accepted shape, with its counts: one passing shape is enough. Each problem has the
 * JSON Pointer of the bad field, for example `/props/slots` or `/rows/points/1/value`. No problem means a valid input.
 *
 * @param catalog - The catalog.
 * @param id - The id of the record.
 * @param props - The props.
 * @param rows - The data of a shape. A component with no accepted shape takes no rows.
 * @param shapes - The registry of shapes. The default is `SHAPES`.
 */
export function validate(catalog: Catalog, id: string, props: unknown, rows?: unknown, shapes: readonly Shape[] = SHAPES): CatalogProblem[] {
  const record = catalog.find((r) => r.id === id);
  if (record === undefined) return [problem([], `expected the id of a component of the catalog, found ${id}`)];
  return validateRecord(record, props, rows, shapes);
}

/**
 * This function runs the fixtures of a record: each `tests.fit` fixture must pass `validate`, and each `tests.misfit`
 * fixture must give a problem at its `field`. The result is the problems of the run, with the pointer of the fixture.
 */
export function checkRecordTests(record: ComponentRecord, shapes: readonly Shape[] = SHAPES): CatalogProblem[] {
  const out: CatalogProblem[] = [];
  record.tests.fit.forEach((fixture, i) => {
    for (const p of validateRecord(record, fixture.props, fixture.rows, shapes)) out.push(problem(["tests", "fit", i], `the fit fixture gives a problem at ${p.pointer}: ${p.words}`));
  });
  record.tests.misfit.forEach((misfit, i) => {
    const problems = validateRecord(record, misfit.props, misfit.rows, shapes);
    if (!problems.some((p) => p.pointer === misfit.field)) out.push(problem(["tests", "misfit", i], `the misfit fixture gives no problem at ${misfit.field}`));
  });
  return out;
}

/** The record, the module and the props of a block that names `id@major`. */
export interface ResolvedBlock {
  /** The record of the id. */
  readonly record: ComponentRecord;
  /** The major that the block names. */
  readonly major: number;
  /** How the catalog serves the major: the current record, a kept older module, or a migration of the props. */
  readonly via: "current" | "kept" | "migrated";
  /** The module that draws the block. */
  readonly module: ModuleAddress;
  /** The JSON Schema of the props of that module. */
  readonly schema: JsonSchema;
  /** The props for that module: the props of the block, or the props after the migration. */
  readonly props: unknown;
}

/** This function gives a deep copy of JSON data. `JSON.parse` makes an own field for each key, also for `__proto__`. */
const copyData = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** This function applies one migration step to a copy of the props. A step on an absent path does nothing. */
function applyStep(props: unknown, step: MigrationStep): unknown {
  const INDEX = /^(0|[1-9]\d*)$/;
  const read = (root: unknown, segments: readonly string[]): { found: boolean; value: unknown } => {
    let at: unknown = root;
    for (const key of segments) {
      if (Array.isArray(at) && INDEX.test(key) && Number(key) < at.length) at = at[Number(key)];
      else if (isPlainObject(at) && Object.hasOwn(at, key)) at = at[key];
      else return { found: false, value: undefined };
    }
    return { found: true, value: at };
  };
  const parentOf = (root: unknown, pointer: string): { parent: unknown; key: string } | undefined => {
    const segments = pointerSegments(pointer);
    const key = segments.pop();
    if (key === undefined || segments.some(isUnsafeName) || isUnsafeName(key)) return undefined;
    const parent = read(root, segments);
    return parent.found ? { parent: parent.value, key } : undefined;
  };
  const remove = (root: unknown, pointer: string): void => {
    const place = parentOf(root, pointer);
    if (place === undefined) return;
    if (Array.isArray(place.parent) && /^(0|[1-9]\d*)$/.test(place.key)) place.parent.splice(Number(place.key), 1);
    else if (isPlainObject(place.parent)) delete (place.parent as Record<string, unknown>)[place.key];
  };
  const add = (root: unknown, pointer: string, value: unknown): void => {
    const place = parentOf(root, pointer);
    if (place === undefined) return;
    if (Array.isArray(place.parent)) {
      const index = place.key === "-" ? place.parent.length : Number(place.key);
      if (Number.isInteger(index) && index >= 0 && index <= place.parent.length) place.parent.splice(index, 0, copyData(value));
    } else if (isPlainObject(place.parent)) {
      Object.defineProperty(place.parent, place.key, { value: copyData(value), enumerable: true, writable: true, configurable: true });
    }
  };
  switch (step.op) {
    case "add":
      add(props, step.path, step.value);
      break;
    case "remove":
      remove(props, step.path);
      break;
    case "move": {
      const got = read(props, pointerSegments(step.from));
      if (!got.found) break;
      remove(props, step.from);
      add(props, step.path, got.value);
      break;
    }
  }
  return props;
}

/**
 * This function applies the rule of an older major. A block names a component as `id` or `id@major`. The rule:
 *
 * 1. The major of the record serves the block with the module of the record.
 * 2. An older major in `majors` serves the block with its kept module and its props schema. The props do not change.
 * 3. Else a migration `from` that major changes a copy of the props, and the module of the record serves the block.
 * 4. Else the result is a problem: the catalog keeps no module and no migration for that major.
 *
 * The function does not validate the props. Call `validate`, or the checker of `schema`, after it.
 */
export function resolveMajor(catalog: Catalog, ref: string, props: unknown): Result<ResolvedBlock, readonly CatalogProblem[]> {
  const match = /^([^@]+)(?:@(0|[1-9]\d*))?$/.exec(ref);
  if (match === null) return err([problem([], `expected a block reference id or id@major, found ${ref}`)]);
  const id = match[1] as string;
  const record = catalog.find((r) => r.id === id);
  if (record === undefined) return err([problem([], `expected the id of a component of the catalog, found ${id}`)]);
  const current = majorOf(record.version);
  const major = match[2] === undefined ? current : Number(match[2]);
  if (major === current) return ok({ record, major, via: "current", module: record.module, schema: record.props, props });
  if (major > current) return err([problem([], `expected a major of ${id} not larger than ${current}, found ${major}`)]);
  const kept = record.majors?.find((m) => m.major === major);
  if (kept !== undefined) return ok({ record, major, via: "kept", module: kept.module, schema: kept.props, props });
  const migration = record.migrations?.find((m) => m.from === major);
  if (migration !== undefined) {
    const migrated = migration.steps.reduce(applyStep, props === undefined ? undefined : copyData(props));
    return ok({ record, major, via: "migrated", module: record.module, schema: record.props, props: migrated });
  }
  return err([problem([], `the catalog keeps no module and no migration for major ${major} of ${id}`)]);
}

/** This function gives the text of a thrown value. It never throws. */
function thrownText(error: unknown): string {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return "a value with no text";
  }
}

/**
 * This function gives the words of a component for a search. It loads the module of the field `text` of the record,
 * and it starts the export on the props and the rows. A record with no field `text` gives an empty list, and no load.
 *
 * The function does not throw, and the promise does not reject. A failed load, an absent export, a function that
 * throws and a result that is not a list of texts each give a problem. The pointer names the field of the record.
 * The function does not check the props and the rows: call `validate` before it.
 *
 * @param record - The record of the component.
 * @param load - The function of the host that gives the module of an `href`, for example with `import()`.
 * @param props - The props of the block.
 * @param rows - The rows of the block.
 */
export async function wordsOf(
  record: ComponentRecord,
  load: (href: string) => Promise<unknown>,
  props: unknown,
  rows?: unknown,
): Promise<Result<readonly string[], readonly CatalogProblem[]>> {
  const address = record.text;
  if (address === undefined) return ok([]);
  const fail = (field: "href" | "export", words: string): Result<readonly string[], readonly CatalogProblem[]> => err([problem(["text", field], words)]);
  let module: unknown;
  try {
    module = await load(address.href);
  } catch (error) {
    return fail("href", `the module ${address.href} did not load: ${thrownText(error)}`);
  }
  try {
    const run = typeof module === "object" && module !== null && Object.hasOwn(module, address.export) ? (module as Fields)[address.export] : undefined;
    if (typeof run !== "function") return fail("export", `the module ${address.href} has no function ${address.export}`);
    const words: unknown = (run as TextFunction)(props, rows);
    // A copy of the list: a hole of a sparse list becomes `undefined`, which is not a text.
    const list: unknown[] = Array.isArray(words) ? Array.from(words as readonly unknown[]) : [undefined];
    if (!list.every((word) => typeof word === "string")) return fail("export", `the function ${address.export} did not give a list of texts`);
    return ok(list);
  } catch (error) {
    return fail("export", `the function ${address.export} failed: ${thrownText(error)}`);
  }
}
