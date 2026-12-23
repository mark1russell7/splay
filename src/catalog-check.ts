/**
 * The checks that the records of the catalog share: the component records of `catalog.ts` and the control records of
 * `controls.ts`. Each check adds a problem with the JSON Pointer of its field. The module has no I/O.
 */

import { isPlainObject, kindOf, type Fields, type Path } from "@mark1russell7/optional/read";
import { pointerText } from "@mark1russell7/optional/schema";

/** The address of a module: a path of the site under `/shared/`, and the name of the export of the mount function. */
export interface ModuleAddress {
  /** The path of the module. It starts with `/shared/`. It has no `.` or `..` segment, no query and no origin. */
  readonly href: string;
  /** The name of the export of the module. */
  readonly export: string;
}

/** A problem: the JSON Pointer (RFC 6901) of the bad field, and the problem in words. */
export interface CatalogProblem {
  /** The JSON Pointer of the bad field. An empty text is the root. */
  readonly pointer: string;
  /** The problem, in words. */
  readonly words: string;
}

/** This function makes a problem at `path`. */
export const problem = (path: Path, words: string): CatalogProblem => ({ pointer: pointerText(path), words });

/** The form of an id: lower case words with hyphens, with dots between groups. */
export const ID: RegExp = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
/** The form of a name: lower case words with hyphens. */
export const NAME: RegExp = /^[a-z][a-z0-9-]*$/;
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/;
const HREF_SEGMENT = /^[A-Za-z0-9._@~+-]+$/;

/** This function finds each value that JSON cannot hold: a function, a symbol, a bigint, a cycle, a class instance. */
export function nonData(value: unknown, path: Path, stack: Set<object>, out: CatalogProblem[]): void {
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

/** This function gives the own field `key` of a record. */
export const own = (record: Fields, key: string): unknown => (Object.hasOwn(record, key) ? record[key] : undefined);

/** This function tells if a value is a text with one character or more that is not a space. */
export const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** This function checks a module address at `path`. */
export function checkModule(value: unknown, path: Path, out: CatalogProblem[]): void {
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

/** This function checks a list at `path` and calls `each` for each item. */
export function checkList(value: unknown, path: Path, words: string, out: CatalogProblem[], each: (item: unknown, at: Path) => void): void {
  if (!Array.isArray(value)) {
    out.push(problem(path, `expected ${words}, found ${kindOf(value)}`));
    return;
  }
  value.forEach((item: unknown, i) => each(item, [...path, i]));
}
