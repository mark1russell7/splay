/**
 * The names that a part or a field cannot have. A shape and a binding are data, and a record of the data of a shape
 * has their names as its keys. A write of the key `__proto__` changes the prototype of a record. Each record gets
 * `constructor` from its prototype, and each function has a `prototype`, so code that merges records by name goes
 * wrong with these names. This module is not an entry of the package. It has no dependency.
 */

const UNSAFE_NAMES: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** The unsafe names, for the text of an error. */
export const UNSAFE_NAMES_TEXT: string = "__proto__, constructor and prototype";

/** The expected value of the error of an unsafe part name. */
export const SAFE_PART_NAME: string = `part name other than ${UNSAFE_NAMES_TEXT}`;

/** The expected value of the error of an unsafe field name. */
export const SAFE_FIELD_NAME: string = `field name other than ${UNSAFE_NAMES_TEXT}`;

/** This function tells if a value is a name that a part or a field cannot have. */
export function isUnsafeName(name: unknown): boolean {
  return typeof name === "string" && UNSAFE_NAMES.has(name);
}

/** The names of a shape: the name of each part and of each of its fields. A `Shape` of the entry `/shapes` has this form. */
export interface NamedParts {
  /** The parts. */
  readonly parts: readonly { readonly name: string; readonly fields: readonly { readonly name: string }[] }[];
}

/**
 * This function gives the place of the first unsafe name of a shape: the name of the part, and then the name of the
 * field when the field has the unsafe name. A shape with no unsafe name gives `undefined`.
 */
export function unsafeNameOf(shape: NamedParts): readonly string[] | undefined {
  for (const part of shape.parts) {
    if (isUnsafeName(part.name)) return [part.name];
    for (const field of part.fields) {
      if (isUnsafeName(field.name)) return [part.name, field.name];
    }
  }
  return undefined;
}
