/**
 * The checks of the fields of a document that the entries `/bind`, `/chart` and `/live` share. This module is not an entry of
 * the package. Its one dependency is `@mark1russell7/optional`.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { decodeFields, fieldOf, isPlainObject, kindOf, type DecodeError, type Decoder, type Fields, type Path } from "@mark1russell7/optional/read";

const anyValue: Decoder<unknown> = (value) => ok(value);

/**
 * This function refuses the first own field of a record that `keys` does not name. The refusal is the one of
 * `decodeFields`, with the path below `at`.
 */
export function refuseOthers(record: Fields, keys: readonly string[], at: Path): Result<unknown, DecodeError> {
  const checked = decodeFields(Object.fromEntries(keys.map((key) => [key, anyValue])), { unknown: "refuse" })(record);
  return checked.tag === "err" ? err({ ...checked.error, path: [...at, ...checked.error.path] }) : checked;
}

/** This function tells if a value is a text with a character that is not a space. */
export const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/**
 * This function gives the error of the first value that JSON cannot hold, below `at`: a number that is not finite, a
 * function, a symbol, a bigint, `undefined` in an array, a cycle, or an object that is not a plain record or an array.
 * A field with the value `undefined` is an absent field, as in JSON. A value that JSON can hold gives `undefined`.
 */
export function firstNonJson(value: unknown, at: Path, stack: Set<object> = new Set()): DecodeError | undefined {
  const bad = (expected: string): DecodeError => ({ path: at, expected, found: kindOf(value) });
  if (value === null || typeof value === "string" || typeof value === "boolean") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? undefined : bad("finite number");
  if (typeof value !== "object") return bad("JSON value");
  if (stack.has(value)) return bad("JSON value with no cycle");
  if (!Array.isArray(value) && !isPlainObject(value)) return bad("JSON value");
  stack.add(value);
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const found = firstNonJson(value[i], [...at, i], stack);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    for (const key of Object.keys(value)) {
      const item = (value as Fields)[key];
      if (item === undefined) continue;
      const found = firstNonJson(item, [...at, key], stack);
      if (found !== undefined) return found;
    }
    return undefined;
  } finally {
    stack.delete(value);
  }
}

/** A reference of an argument: the name of a field of the page state, or of the payload of an event. */
export type ArgReference = { readonly $state: string } | { readonly $event: string };

/**
 * An argument of a source: a JSON literal, a reference, or a list or a record of arguments. An argument holds no
 * expression. A record with a key that starts with `$` is a reference, and it has only that key.
 */
export type Arg = string | number | boolean | null | ArgReference | readonly Arg[] | { readonly [key: string]: Arg };

/** The values that a reference of an argument reads. */
export interface ArgValues {
  /** The page state. An argument `{ $state: name }` reads the field `name` of it. */
  readonly state?: Fields;
  /** The payload of the event that started the read. An argument `{ $event: name }` reads the field `name` of it. */
  readonly event?: Fields;
}

/** The key of a reference: `$state` reads the page state, and `$event` reads the payload of an event. */
export type ArgMark = "$state" | "$event";

const ARG_MARKS: readonly ArgMark[] = ["$state", "$event"];
const referenceText = (marks: readonly ArgMark[]): string => `reference ${marks.map((mark) => `{ ${mark}: name }`).join(" or ")}`;
const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });

/**
 * This function reads one argument. With no `values`, it only checks the form and gives the argument. With `values`,
 * it gives the argument with the value of each reference. `marks` is the references that an argument can have.
 */
export function readArg(value: unknown, at: Path, values: ArgValues | undefined, marks: readonly ArgMark[] = ARG_MARKS): Result<unknown, DecodeError> {
  if (value === null || typeof value === "string" || typeof value === "boolean") return ok(value);
  if (typeof value === "number") return Number.isFinite(value) ? ok(value) : fail(at, "finite number", value);
  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = readArg(value[i], [...at, i], values, marks);
      if (item.tag === "err") return item;
      items.push(item.value);
    }
    return ok(items);
  }
  if (!isPlainObject(value)) return fail(at, `JSON literal or ${referenceText(marks)}`, value);
  const keys = Object.keys(value);
  const mark = keys.find((key) => key.startsWith("$"));
  if (mark !== undefined) {
    const name = value[mark];
    if (keys.length !== 1 || !marks.some((one) => one === mark) || !isName(name)) return fail(at, referenceText(marks), value);
    if (values === undefined) return ok(value);
    const found = fieldOf(mark === "$state" ? values.state : values.event, name);
    return found === undefined ? fail(at, `${mark === "$state" ? "state" : "event"} field ${JSON.stringify(name)}`, found) : ok(found);
  }
  const entries: [string, unknown][] = [];
  for (const key of keys) {
    const item = readArg(value[key], [...at, key], values, marks);
    if (item.tag === "err") return item;
    entries.push([key, item.value]);
  }
  // `Object.fromEntries` makes an own field also for the key `__proto__`.
  return ok(Object.fromEntries(entries));
}
