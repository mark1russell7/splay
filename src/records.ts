/**
 * The entry `/records`: the functions for the maker of component records. They make records from short entries, and they read the fields of
 * a JSON Schema. The entry `/catalog` has them too, with the checks and the rank.
 *
 * A page with a kit of many small parts loads this entry at its start. So the module imports nothing at run time. It has no I/O.
 */

import type { ComponentRecord, JsonSchema } from "./catalog.js";

/** The fields of a component record of version 1. */
export const RECORD_KEYS: ReadonlySet<string> = new Set([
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

/**
 * This function gives a record with only the fields of a component record. A host can keep fields of its own on a record,
 * for example a longer text for its gallery, but `checkRecord` refuses each field that it does not know.
 */
export function bareRecord(record: ComponentRecord): ComponentRecord {
  return Object.fromEntries(Object.entries(record).filter(([key]) => RECORD_KEYS.has(key))) as unknown as ComponentRecord;
}

/** A component record with no field `order`: the place in the list gives it. Only `id` and `hint` are necessary. An entry can have more fields of the host. */
export type RecordEntry = Pick<ComponentRecord, "id" | "hint"> & Partial<Omit<ComponentRecord, "id" | "hint" | "order">>;

/** The fields that a host gives for an entry that leaves them out. `places` and `module` have no default of their own. */
export type EntryFill = Pick<ComponentRecord, "places" | "module"> & Partial<Omit<ComponentRecord, "id" | "hint" | "order">>;

/** The options of `recordsOf`. */
export interface RecordsOptions<E extends RecordEntry> {
  /** The order of the first record. Each next record has one more. The default is 0. */
  readonly order?: number;
  /** This function gives the fields that an entry leaves out. A field of the entry wins. */
  fill(entry: E): EntryFill;
}

/** The words of the last group of an id: `kit.tracker-bars` gives `tracker` and `bars`. */
const wordsOfId = (id: string): string[] => id.slice(id.lastIndexOf(".") + 1).split("-");

/**
 * This function makes component records from short entries. The order of the entries is the order of the catalog.
 *
 * - A field comes from the entry, else from `fill`, else from the defaults here.
 * - The defaults are the version `1.0.0`, the kind `frame`, the layer `part`, no icon, no shape, no event, props of any object and an empty preview.
 * - The title is the words of the last group of the id, and the fit words are the same words with the weight 1.
 * - A record keeps each field of its entry, also a field of the host. `bareRecord` takes the fields of the host out.
 *
 * The function does not check the records. Give them to `checkCatalog`.
 */
export function recordsOf<E extends RecordEntry>(entries: readonly E[], options: RecordsOptions<E>): readonly (E & ComponentRecord)[] {
  const { order = 0 } = options;
  return Object.freeze(
    entries.map((entry, index) => {
      const words = wordsOfId(entry.id);
      const title = words.join(" ");
      const defaults: Omit<ComponentRecord, "id" | "hint" | "order" | "places" | "module"> = {
        version: "1.0.0",
        kind: "frame",
        title: title.charAt(0).toUpperCase() + title.slice(1),
        icon: [],
        layer: "part",
        accepts: [],
        props: { type: "object" },
        actions: [],
        fits: [{ words, weight: 1 }],
        preview: { props: {} },
        tests: { fit: [{ props: {} }], misfit: [] },
      };
      return Object.freeze({ ...defaults, ...options.fill(entry), ...entry, order: order + index }) as E & ComponentRecord;
    }),
  );
}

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

/** This function gives the fields of a value of JSON. A list and a value with no fields give none. */
const fieldsIn = (value: unknown): Readonly<Record<string, unknown>> => (Array.isArray(value) ? {} : Object(value) === value ? (value as Readonly<Record<string, unknown>>) : {});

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
 * object with no `properties` or with `patternProperties` give no word. An object with `properties` only gives a word, also when a
 * JSON Schema allows the field. A field that only `anyOf` or `$ref` names also gives a word. `validate` is the check of a full schema.
 */
export function unknownFields(value: unknown, schema: JsonSchema): string[] {
  const out: string[] = [];
  const walk = (here: unknown, at: unknown, where: string): void => {
    const { properties: named, patternProperties: patterns, additionalProperties: more = false } = fieldsIn(at);
    if (named === undefined) return;
    const properties = fieldsIn(named);
    for (const [key, child] of Object.entries(fieldsIn(here))) {
      if (!Object.hasOwn(properties, key)) {
        if (more === false && patterns === undefined) out.push(where === "" ? key : `${where}: ${key}`);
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
