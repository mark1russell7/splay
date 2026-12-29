/**
 * The config of a live part, as data: a source, an operation, the input of the operation, the path of the value in the
 * answer, and what the part shows with no value. A page document can store it, because it holds no function.
 *
 * `checkLivePart` checks a config, and `LIVE_PART_SCHEMA` is the same rule as a JSON Schema. A test holds that the two
 * agree. This module is a part of the entry `/live`. It does no I/O.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, formatPointer, isRecord, parsePointer, readPointer, kindOf, type DecodeError, type Fields, type Path } from "@mark1russell7/optional/read";
import type { JsonSchema } from "@mark1russell7/optional/schema";
import { firstNonJson, isName, readArg, refuseOthers } from "./fields.js";

/**
 * The input of an operation: a JSON value, with references to the values of the page. `{ $state: "team" }` is the value
 * `team` of the page. It holds no expression. A record with a key that starts with `$` is a reference, and it has only
 * that key.
 */
export type LiveInput = string | number | boolean | null | { readonly $state: string } | readonly LiveInput[] | { readonly [key: string]: LiveInput };

/** What a part shows in place of a value: a text, or rows for the component, for example an empty list. */
export type LiveStandIn = { readonly text: string } | { readonly rows: unknown };

/** The config of a live part. */
export interface LivePartConfig {
  /** The name of the source. The host gives it a meaning, for example a server or a store. */
  readonly source: string;
  /** The operation of the source, for example `tasks.list`. */
  readonly operation: string;
  /** The input of the operation. The default is a record with no field. */
  readonly input?: LiveInput;
  /** The path of the value in each answer, as a JSON Pointer (RFC 6901). The default is the full answer. */
  readonly path?: string;
  /** The stand-in while there is no value. With none, the part is empty. */
  readonly loading?: LiveStandIn;
  /** The stand-in for an error with no value before it. With none, the part is empty. */
  readonly failed?: LiveStandIn;
  /** The stand-in for an empty value. With none, the component gets the empty value. */
  readonly empty?: LiveStandIn;
}

const STAND_INS = ["loading", "failed", "empty"] as const;
const KEYS: readonly string[] = ["source", "operation", "input", "path", ...STAND_INS];
const NAME: JsonSchema = { type: "string", pattern: "\\S" };
const STAND_IN: JsonSchema = { $ref: "#/$defs/standIn" };

/** The JSON Schema (draft 2020-12) of a config. `checkLivePart` accepts the same JSON values. */
export const LIVE_PART_SCHEMA: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Live part",
  description: "A component that follows an operation of a source.",
  type: "object",
  required: ["source", "operation"],
  additionalProperties: false,
  properties: {
    source: { ...NAME, description: "The name of the source." },
    operation: { ...NAME, description: "The operation of the source." },
    input: { $ref: "#/$defs/input", description: "The input of the operation: a JSON value. { $state: name } is a value of the page." },
    path: { type: "string", pattern: "^(?:/(?:[^~/]|~[01])*)*$", description: "The path of the value in each answer, as a JSON Pointer." },
    loading: { ...STAND_IN, description: "The part shows it while there is no value." },
    failed: { ...STAND_IN, description: "The part shows it for an error with no value before it." },
    empty: { ...STAND_IN, description: "The part shows it for an empty value." },
  },
  $defs: {
    input: {
      if: { type: "object" },
      then: {
        anyOf: [
          { required: ["$state"], additionalProperties: false, properties: { $state: NAME } },
          { propertyNames: { pattern: "^(?!\\$)" }, additionalProperties: { $ref: "#/$defs/input" } },
        ],
      },
      else: { items: { $ref: "#/$defs/input" } },
    },
    standIn: {
      type: "object",
      oneOf: [
        { required: ["text"], additionalProperties: false, properties: { text: { type: "string", description: "A plain text." } } },
        { required: ["rows"], additionalProperties: false, properties: { rows: { description: "The rows that the component gets." } } },
      ],
    },
  },
};

const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });

/**
 * This function checks a config, for example one of a page document. The error names the path of the first bad field, for
 * example `["input", "team"]`. The rules:
 *
 * - The config is JSON data with only the fields of `LivePartConfig`.
 * - The source and the operation are texts with a character that is not a space.
 * - A reference of the input is `{ $state: name }`, with no other key.
 * - The path is a JSON Pointer. An empty text is the full answer.
 * - A stand-in has the field `text` or the field `rows`, and not the two.
 */
export function checkLivePart(definition: unknown): Result<LivePartConfig, DecodeError> {
  if (!isRecord(definition)) return fail([], "record", definition);
  const bad = firstNonJson(definition, []);
  if (bad !== undefined) return err(bad);
  const others = refuseOthers(definition, KEYS, []);
  if (others.tag === "err") return others;
  for (const key of ["source", "operation"]) {
    if (!isName(fieldOf(definition, key))) return fail([key], "text", fieldOf(definition, key));
  }
  const input = fieldOf(definition, "input");
  if (input !== undefined) {
    const read = readArg(input, ["input"], undefined, ["$state"]);
    if (read.tag === "err") return read;
  }
  const path = fieldOf(definition, "path");
  if (path !== undefined && parsePointer(path) === undefined) return fail(["path"], "path in the answer: a JSON Pointer, for example /rows", path);
  for (const key of STAND_INS) {
    const standIn = fieldOf(definition, key);
    if (standIn === undefined) continue;
    if (!isRecord(standIn)) return fail([key], "record with the field text or the field rows", standIn);
    const extra = refuseOthers(standIn, ["text", "rows"], [key]);
    if (extra.tag === "err") return extra;
    const text = fieldOf(standIn, "text");
    if ((text === undefined) === (fieldOf(standIn, "rows") === undefined)) return fail([key], "one of the fields text and rows", standIn);
    if (text !== undefined && typeof text !== "string") return fail([key, "text"], "text", text);
  }
  return ok(definition as unknown as LivePartConfig);
}

/**
 * This function gives the input of a checked config with the values of the page. The error is the name of the first value
 * that the page does not have. A value of the page with the value `null` is a value.
 */
export function resolveLiveInput(input: LiveInput | undefined, values: Fields): Result<unknown, string> {
  if (input === undefined) return ok({});
  const read = readArg(input, [], { state: values }, ["$state"]);
  return read.tag === "ok" ? read : err(String(fieldOf(readPointer(input, formatPointer(read.error.path)), "$state")));
}
