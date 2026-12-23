/**
 * The control records of the catalog: one record for each control part of a design kit, as data. A control part is a
 * class of the host, for example the class of a button. It mounts no view of data, so it is not a `ComponentRecord`.
 *
 * A record names the rules of a composition, the facts that the part shows, where it shows its state, and its cost. So a
 * gate can read a page as its parts, hold the rules, and add the costs. `checkControls` checks a list of records.
 * `costOfControls` gives the cost of a page. The functions do no I/O.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { isPlainObject, kindOf, type Fields, type Path } from "@mark1russell7/optional/read";
import { NAME, ID, checkList, checkModule, isText, nonData, own, problem, type CatalogProblem, type ModuleAddress } from "./catalog-check.js";

/** The kind of a control: the main action, a second action, a toggle, a control that opens more, a link or a field. */
export type ControlKind = "primary" | "secondary" | "toggle" | "more" | "link" | "field";

/** The kinds of a control, in the order of the documentation. */
export const CONTROL_KINDS: readonly ControlKind[] = ["primary", "secondary", "toggle", "more", "link", "field"];

/** The size step of a control: the standard size, a small size, or the size of the text around it. */
export type ControlSize = "md" | "sm" | "text";

/** The size steps, from the largest to the smallest. */
export const CONTROL_SIZES: readonly ControlSize[] = ["md", "sm", "text"];

/** A fact that a control shows. A text next to the control does not say it again. */
export type ControlShow = "action" | "state" | "value" | "count";

/** The facts that a control can show. */
export const CONTROL_SHOWS: readonly ControlShow[] = ["action", "state", "value", "count"];

/** The id of a composition rule of `CONTROL_RULES`. */
export type ControlRule = "primary-last" | "one-primary" | "whole-part" | "has-name" | "state-in-control";

/** The composition rules, each with its words. A host can give its own table to `checkControl`. */
export const CONTROL_RULES: Readonly<Record<ControlRule, string>> = {
  "primary-last": "The main action is the last action of its group.",
  "one-primary": "A group has at most one main action.",
  "whole-part": "A class that changes a part is on an element that has the class of the part.",
  "has-name": "A control that shows only an icon has a name for a screen reader.",
  "state-in-control": "A switch, a checkbox, a radio or a tab shows its state in an attribute.",
};

/** The cost of a control part. A tool measures it from the code of the host. */
export interface ControlCost {
  /** The bytes of the CSS rules of the part, before the compression. */
  readonly cssBytes: number;
  /** The bytes of the module of the part, before the compression. A part with no module has 0. */
  readonly scriptBytes: number;
  /** The time to style, lay out and paint one control, in milliseconds, on the device that the host names. No value is no measure. */
  readonly renderMs?: number;
}

/** A control record, version 1. It is plain data: it has no function. */
export interface ControlRecord {
  /** The id: lower case words with hyphens, with dots between groups, for example `icon-button`. */
  readonly id: string;
  /** The class that makes an element this part, for example `k-btn`. */
  readonly class: string;
  /** The size step. */
  readonly size: ControlSize;
  /** The kind that the class gives. With no kind, the kind comes from the attributes of the element. */
  readonly kind?: ControlKind;
  /** The ids of the parts that this part changes. The class of one of them is on the same element. */
  readonly needs?: readonly string[];
  /** One text about the use of the part, for a person. */
  readonly use: string;
  /** The ids of the composition rules, for example the ids of `CONTROL_RULES`. */
  readonly rules: readonly string[];
  /** The facts that the part shows. */
  readonly shows: readonly ControlShow[];
  /** The attributes that show the state in the part, for example `aria-pressed`. An empty list is a part with no state. */
  readonly state: readonly string[];
  /** The module that makes the part. A part with no module is only a class. */
  readonly module?: ModuleAddress;
  /** The cost of the part. */
  readonly cost?: ControlCost;
}

const CONTROL_KEYS: ReadonlySet<string> = new Set(["id", "class", "size", "kind", "needs", "use", "rules", "shows", "state", "module", "cost"]);
const CLASS = /^-?[A-Za-z_][\w-]*$/;

/** This function checks a list of unique texts at `key` of a record. Each text must pass `fits`. */
function checkTexts(record: Fields, key: string, words: string, each: string, fits: (text: string) => boolean, out: CatalogProblem[]): void {
  const seen = new Set<string>();
  checkList(own(record, key), [key], words, out, (item, at) => {
    if (typeof item !== "string" || !fits(item)) out.push(problem(at, `expected ${each}`));
    else if (seen.has(item)) out.push(problem(at, `expected each text one time: ${item} is in the list two times`));
    else seen.add(item);
  });
}

/** This function checks the cost of a record. */
function checkCost(cost: unknown, path: Path, hasModule: boolean, out: CatalogProblem[]): void {
  if (!isPlainObject(cost)) {
    out.push(problem(path, `expected { cssBytes, scriptBytes, renderMs? }, found ${kindOf(cost)}`));
    return;
  }
  for (const key of ["cssBytes", "scriptBytes"]) {
    const bytes = own(cost, key);
    if (!Number.isInteger(bytes) || (bytes as number) < 0) out.push(problem([...path, key], "expected a count of bytes: an integer of 0 or more"));
  }
  if (!hasModule && typeof own(cost, "scriptBytes") === "number" && (own(cost, "scriptBytes") as number) > 0) {
    out.push(problem([...path, "scriptBytes"], "expected 0: the part has no module"));
  }
  const render = own(cost, "renderMs");
  if (render !== undefined && (typeof render !== "number" || !Number.isFinite(render) || render < 0)) out.push(problem([...path, "renderMs"], "expected a time of 0 ms or more"));
  for (const key of Object.keys(cost)) {
    if (key !== "cssBytes" && key !== "scriptBytes" && key !== "renderMs") out.push(problem([...path, key], "a field that a cost does not have"));
  }
}

/**
 * This function checks a control record. The result is the record, or each problem with its JSON Pointer. It refuses a
 * function, a field that version 1 does not have, a class that CSS cannot name, and a rule that is not in `rules`.
 *
 * @param record - The record, as data.
 * @param rules - The composition rules of the host, by their ids. The default is `CONTROL_RULES`.
 */
export function checkControl(record: unknown, rules: Readonly<Record<string, string>> = CONTROL_RULES): Result<ControlRecord, readonly CatalogProblem[]> {
  const out: CatalogProblem[] = [];
  nonData(record, [], new Set(), out);
  if (out.length > 0) return err(out);
  if (!isPlainObject(record)) return err([problem([], `expected a control record, found ${kindOf(record)}`)]);
  for (const key of Object.keys(record)) {
    if (!CONTROL_KEYS.has(key)) out.push(problem([key], "a field that version 1 of the control record does not have"));
  }
  const id = own(record, "id");
  if (typeof id !== "string" || !ID.test(id)) out.push(problem(["id"], "expected lower case words with hyphens, with dots between groups"));
  const name = own(record, "class");
  if (typeof name !== "string" || !CLASS.test(name)) out.push(problem(["class"], "expected one class name, with no dot and no space"));
  if (!CONTROL_SIZES.includes(own(record, "size") as ControlSize)) out.push(problem(["size"], `expected one of ${CONTROL_SIZES.join(", ")}`));
  const kind = own(record, "kind");
  if (kind !== undefined && !CONTROL_KINDS.includes(kind as ControlKind)) out.push(problem(["kind"], `expected one of ${CONTROL_KINDS.join(", ")}`));
  if (!isText(own(record, "use"))) out.push(problem(["use"], "expected a text"));
  if (own(record, "needs") !== undefined) checkTexts(record, "needs", "a list of ids", "the id of a different part", (text) => ID.test(text) && text !== id, out);
  checkTexts(record, "rules", "a list of rules", "the id of a composition rule", (text) => Object.hasOwn(rules, text), out);
  checkTexts(record, "shows", "a list of facts", `one of ${CONTROL_SHOWS.join(", ")}`, (text) => CONTROL_SHOWS.includes(text as ControlShow), out);
  checkTexts(record, "state", "a list of attributes", "the name of an attribute", (text) => NAME.test(text), out);
  const module = own(record, "module");
  if (module !== undefined) checkModule(module, ["module"], out);
  const cost = own(record, "cost");
  if (cost !== undefined) checkCost(cost, ["cost"], module !== undefined, out);
  return out.length > 0 ? err(out) : ok(record as unknown as ControlRecord);
}

/**
 * This function checks a list of control records. It checks each record. It refuses two records with one id or one class,
 * and a record that needs a part that is not in the list. Each problem has its JSON Pointer in the list, for example `/2/needs/0`.
 *
 * @param controls - The list of records, as data.
 * @param rules - The composition rules of the host, by their ids. The default is `CONTROL_RULES`.
 */
export function checkControls(controls: unknown, rules: Readonly<Record<string, string>> = CONTROL_RULES): Result<readonly ControlRecord[], readonly CatalogProblem[]> {
  if (!Array.isArray(controls)) return err([problem([], `expected a list of control records, found ${kindOf(controls)}`)]);
  const out: CatalogProblem[] = [];
  const first = { id: new Map<string, number>(), class: new Map<string, number>() };
  controls.forEach((record: unknown, i) => {
    const result = checkControl(record, rules);
    if (result.tag === "err") out.push(...result.error.map((p) => ({ pointer: `/${i}${p.pointer}`, words: p.words })));
    if (!isPlainObject(record)) return;
    for (const key of ["id", "class"] as const) {
      const value = own(record, key);
      if (typeof value !== "string") continue;
      const before = first[key].get(value);
      if (before === undefined) first[key].set(value, i);
      else out.push(problem([i, key], `expected a unique ${key}: the record ${before} has the ${key} ${value}`));
    }
  });
  controls.forEach((record: unknown, i) => {
    const needs = isPlainObject(record) ? own(record, "needs") : undefined;
    if (!Array.isArray(needs)) return;
    needs.forEach((id: unknown, at) => {
      if (typeof id === "string" && ID.test(id) && !first.id.has(id)) out.push(problem([i, "needs", at], `expected the id of a record of the list, found ${id}`));
    });
  });
  return out.length > 0 ? err(out) : ok(controls as readonly ControlRecord[]);
}

/** The cost of the controls of a page. */
export interface ControlsCost {
  /** The bytes of the CSS rules. Each part counts one time. */
  readonly cssBytes: number;
  /** The bytes of the modules. A module that two parts share counts one time. */
  readonly scriptBytes: number;
  /** The render time of all the controls, in milliseconds: the time of each part multiplied by its count. */
  readonly renderMs: number;
  /** The ids of the used parts with no render time. With one or more, `renderMs` is a lower limit. */
  readonly unmeasured: readonly string[];
}

/**
 * This function gives the cost of a page from the count of its controls by part. The bytes of a part count one time, and
 * its render time counts for each control. A part with no cost adds no bytes, and its id is in `unmeasured`.
 *
 * @param controls - The control records.
 * @param counts - The count of the controls of the page, by the id of the part. An id with no record costs nothing.
 */
export function costOfControls(controls: readonly ControlRecord[], counts: Readonly<Record<string, number>>): ControlsCost {
  const modules = new Map<string, number>();
  const unmeasured: string[] = [];
  let cssBytes = 0;
  let renderMs = 0;
  for (const { id, module, cost } of controls) {
    const count = Object.hasOwn(counts, id) ? (counts[id] as number) : 0;
    if (!(count > 0)) continue;
    cssBytes += cost?.cssBytes ?? 0;
    if (module !== undefined) modules.set(module.href, Math.max(modules.get(module.href) ?? 0, cost?.scriptBytes ?? 0));
    if (cost?.renderMs === undefined) unmeasured.push(id);
    else renderMs += cost.renderMs * count;
  }
  return { cssBytes, scriptBytes: [...modules.values()].reduce((sum, bytes) => sum + bytes, 0), renderMs, unmeasured };
}
