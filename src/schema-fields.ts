/**
 * The fields of a JSON Schema as a flat list, for a table of the options of a component. This module is a part of the
 * entry `/catalog`. It has no I/O.
 */

import { isPlainObject, type Fields } from "@mark1russell7/optional/read";
import type { JsonSchema } from "@mark1russell7/optional/schema";

/** One field of a schema. */
export interface SchemaField {
  /** The path of the object or the list that holds the field, for example `rows` or `rows.parts`. It is empty for a field of the root. */
  readonly at: string;
  /** The name of the field. */
  readonly name: string;
  /** True when the schema names the field in `required`. */
  readonly required: boolean;
  /** The `description` of the field, or an empty text. */
  readonly says: string;
}

const fieldsIn = (value: unknown): Fields => (isPlainObject(value) ? value : {});

/**
 * This function gives the fields of a schema, and then the fields of each object and of each list of objects in it.
 * It reads the keywords `properties`, `required`, `items` and `description`. It does not go into `anyOf` or `$ref`.
 * `validate` refuses a field that is not in the list, when the schema has `additionalProperties: false`.
 */
export function schemaFields(schema: JsonSchema, at: string = ""): SchemaField[] {
  const { properties, required } = fieldsIn(schema);
  const fields = Object.entries(fieldsIn(properties));
  const needed = Array.isArray(required) ? required : [];
  const own = fields.map(([name, field]): SchemaField => {
    const { description } = fieldsIn(field);
    return { at, name, required: needed.includes(name), says: typeof description === "string" ? description : "" };
  });
  return [...own, ...fields.flatMap(([name, field]) => schemaFields((fieldsIn(field)["items"] ?? field) as JsonSchema, at === "" ? name : `${at}.${name}`))];
}

/**
 * This function gives each field of a value that the list of fields does not name, with its place: `colour`, or `rows 2: colour`
 * for the second row. A gate writes these words next to a value that a person typed, so a mistyped field does not pass.
 *
 * It goes only into an object or a list of objects whose fields are in the list. So the keys of a free map give no word.
 */
export function unknownFields(value: unknown, fields: readonly SchemaField[]): string[] {
  const known = new Map<string, Set<string>>();
  for (const { at, name } of fields) known.set(at, (known.get(at) ?? new Set()).add(name));
  const out: string[] = [];
  const walk = (here: unknown, at: string, where: string): void => {
    const names = known.get(at);
    if (names === undefined || !isPlainObject(here)) return;
    for (const [key, child] of Object.entries(here)) {
      if (!names.has(key)) {
        out.push(where === "" ? key : `${where}: ${key}`);
        continue;
      }
      const inner = at === "" ? key : `${at}.${key}`;
      const place = where === "" ? key : `${where}, ${key}`;
      if (Array.isArray(child)) child.forEach((item: unknown, i) => walk(item, inner, `${place} ${i + 1}`));
      else walk(child, inner, place);
    }
  };
  walk(value, "", "");
  return out;
}
