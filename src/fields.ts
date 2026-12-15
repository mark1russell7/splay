/**
 * The checks of the fields of a document that the entries `/bind` and `/chart` share. This module is not an entry of
 * the package. Its one dependency is `@mark1russell7/optional`.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { decodeFields, isPlainObject, kindOf, type DecodeError, type Decoder, type Fields, type Path } from "@mark1russell7/optional/read";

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
