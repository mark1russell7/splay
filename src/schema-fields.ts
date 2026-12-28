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
 * This function gives each field of a value that its JSON Schema does not name, with its place: `colour`, or `rows 2: colour`
 * for the second row. A gate writes these words next to a value that a person typed, so a mistyped field does not pass.
 *
 * It reads the same keywords as `schemaFields`. An object that takes more fields (`additionalProperties` with `true` or a schema) and an
 * object with no `properties` give no word. An object with `properties` only gives a word, also when a JSON Schema allows the field.
 */
export function unknownFields(value: unknown, schema: JsonSchema): string[] {
  const out: string[] = [];
  const walk = (here: unknown, at: unknown, where: string): void => {
    const { properties, additionalProperties: more = false } = fieldsIn(at);
    if (!isPlainObject(properties) || !isPlainObject(here)) return;
    for (const [key, child] of Object.entries(here)) {
      if (!Object.hasOwn(properties, key)) {
        if (more === false) out.push(where === "" ? key : `${where}: ${key}`);
        continue;
      }
      const place = where === "" ? key : `${where}, ${key}`;
      const field = properties[key];
      if (Array.isArray(child)) child.forEach((item: unknown, i) => walk(item, fieldsIn(field)["items"], `${place} ${i + 1}`));
      else walk(child, field, place);
    }
  };
  walk(value, schema, "");
  return out;
}
