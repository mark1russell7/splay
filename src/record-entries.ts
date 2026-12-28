/**
 * Short entries of component records. A kit with many small parts gives each part as one entry with only the fields that
 * are special to it, and `recordsOf` gives the full records. This module is a part of the entry `/catalog`. It has no I/O.
 */

import type { ComponentRecord } from "./catalog.js";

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
