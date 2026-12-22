/**
 * The chart documents: a chart is data, in the format `chart/1`. A chart document has a title, a binding of the entry
 * `/bind`, the formula columns, the viewer with its options, and the limit lines. A chart of a table and a chart of a
 * page are the same kind of document.
 *
 * `checkChart` checks a chart document and names the path of the first bad field. `proposeCharts` gives the charts
 * that fit the fields of a source. `chartOfChoice` changes an older chart choice (kind, x, y and series) into a chart
 * document with no loss, and `choiceOfChart` gives the choice back.
 *
 * This entry names no kind of source and draws nothing. It runs no formula: the host runs the program of each formula
 * column. The functions do no I/O. The entry has one dependency, `@mark1russell7/optional`.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, isPlainObject, isRecord, kindOf, parsePointer, type DecodeError, type Fields, type Path } from "@mark1russell7/optional/read";
import { checkBinding, proposeBindings, type Binding, type PartMap, type Source, type SourceDescription } from "./bind.js";
import { list, validate, type Catalog } from "./catalog.js";
import { firstNonJson, isName, refuseOthers } from "./fields.js";
import { SAFE_FIELD_NAME, isUnsafeName } from "./names.js";
import { SHAPES, shapeById, type Shape } from "./shapes.js";

export type { DecodeError, Path } from "@mark1russell7/optional/read";

/** The format of a chart document, version 1. */
export const CHART_FORMAT = "chart/1";

/**
 * A formula column: a column that a program computes from the other columns of each source row. The program is data
 * in the formula language of the host, for example a Vex program. A field of the binding can name the column.
 */
export interface FormulaColumn {
  /** The name of the column. It is not `__proto__`, `constructor` or `prototype`. */
  readonly name: string;
  /** The program, as JSON data. This entry does not run it. */
  readonly program: Fields;
}

/** The viewer of a chart: the id of a component of the catalog, and its options. */
export interface ChartView {
  /** The id of the component, for example `chart.line`. */
  readonly viewer: string;
  /** The options: the props of the component, as JSON data. */
  readonly options?: Fields;
}

/** A limit line: a value on the axis of the measure, and its label. An alert can use the same value. */
export interface ChartLimit {
  /** The value. It is a finite number. */
  readonly value: number;
  /** The label of the line, for example `Budget`. */
  readonly label: string;
}

/** A chart document, version 1. It is JSON, so a file, a link or a saved view can hold it. */
export interface ChartDoc {
  /** The format. It is `chart/1`. */
  readonly format: typeof CHART_FORMAT;
  /** The title. */
  readonly title: string;
  /** The binding of the rows: the source, the shape and the map of the fields. `checkBinding` checks it. */
  readonly bind: Binding;
  /** The formula columns, in their order. A column can read the columns before it. */
  readonly compute?: readonly FormulaColumn[];
  /** The viewer and its options. */
  readonly view: ChartView;
  /** The limit lines. */
  readonly limits?: readonly ChartLimit[];
}

/** The options of `checkChart`. */
export interface ChartCheckOptions {
  /** The shapes that the binding can name. The default is `SHAPES`. */
  readonly shapes?: readonly Shape[];
  /**
   * The catalog of the viewers. With a catalog, the viewer is a component of it, it accepts the shape of the binding,
   * and its JSON Schema accepts the options. With no catalog, the viewer is a text.
   */
  readonly catalog?: Catalog;
}

const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });

/** This function checks a list of formula columns at the path `compute`. */
function checkCompute(compute: unknown): Result<unknown, DecodeError> {
  if (!Array.isArray(compute)) return fail(["compute"], "array of formula columns", compute);
  const names = new Set<string>();
  for (let i = 0; i < compute.length; i++) {
    const column: unknown = compute[i];
    const at: Path = ["compute", i];
    if (!isRecord(column)) return fail(at, "record", column);
    const others = refuseOthers(column, ["name", "program"], at);
    if (others.tag === "err") return others;
    const name = fieldOf(column, "name");
    if (!isName(name)) return fail([...at, "name"], "name of a column", name);
    if (isUnsafeName(name)) return fail([...at, "name"], SAFE_FIELD_NAME, name);
    if (names.has(name)) return fail([...at, "name"], "name that no other formula column has", name);
    names.add(name);
    const program = fieldOf(column, "program");
    if (!isPlainObject(program)) return fail([...at, "program"], "record of a program", program);
    const bad = firstNonJson(program, [...at, "program"]);
    if (bad !== undefined) return err(bad);
  }
  return ok(compute);
}

/** This function checks the viewer and its options at the path `view`. */
function checkView(view: unknown, shape: string, catalog: Catalog | undefined): Result<unknown, DecodeError> {
  if (!isRecord(view)) return fail(["view"], "record", view);
  const others = refuseOthers(view, ["viewer", "options"], ["view"]);
  if (others.tag === "err") return others;
  const viewer = fieldOf(view, "viewer");
  if (!isName(viewer)) return fail(["view", "viewer"], "id of a viewer", viewer);
  const options = fieldOf(view, "options");
  if (options !== undefined) {
    if (!isPlainObject(options)) return fail(["view", "options"], "record of options", options);
    const bad = firstNonJson(options, ["view", "options"]);
    if (bad !== undefined) return err(bad);
  }
  if (catalog === undefined) return ok(view);
  const record = catalog.find((r) => r.id === viewer);
  if (record === undefined) return fail(["view", "viewer"], `id of a component of the catalog: ${catalog.map((r) => r.id).join(", ")}`, viewer);
  if (!record.accepts.some((a) => a.shape === shape)) return fail(["view", "viewer"], `id of a viewer that accepts the shape ${shape}`, viewer);
  // The rows are not part of the document, so only the problems of the props count.
  const problem = validate(catalog, viewer, options ?? {}).find((p) => p.pointer === "/props" || p.pointer.startsWith("/props/"));
  if (problem === undefined) return ok(view);
  const path = (parsePointer(problem.pointer) ?? []).slice(1);
  return err({ path: ["view", "options", ...path], expected: `options that the viewer ${viewer} accepts (${problem.words})`, found: kindOf(path.reduce<unknown>((at, key) => fieldOf(at, key), options ?? {})) });
}

/** This function checks a list of limit lines at the path `limits`. */
function checkLimits(limits: unknown): Result<unknown, DecodeError> {
  if (!Array.isArray(limits)) return fail(["limits"], "array of limit lines", limits);
  for (let i = 0; i < limits.length; i++) {
    const limit: unknown = limits[i];
    const at: Path = ["limits", i];
    if (!isRecord(limit)) return fail(at, "record", limit);
    const others = refuseOthers(limit, ["value", "label"], at);
    if (others.tag === "err") return others;
    const value = fieldOf(limit, "value");
    if (!(typeof value === "number" && Number.isFinite(value))) return fail([...at, "value"], "finite number", value);
    const label = fieldOf(limit, "label");
    if (!isName(label)) return fail([...at, "label"], "label of the line", label);
  }
  return ok(limits);
}

/**
 * This function checks a chart document, for example a chart of a JSON file. The error names the path of the first bad
 * field of the document, in the order of the fields below. The rules:
 *
 * - The document has only the fields `format`, `title`, `bind`, `compute`, `view` and `limits`.
 * - The format is `chart/1`. The title is a text.
 * - The binding passes `checkBinding`. The path of its error starts with `bind`.
 * - Each formula column has a name and a program. The program is a JSON record. No two columns have the same name.
 * - The viewer is a text. The options are a JSON record. With a catalog, the viewer accepts the shape of the binding,
 *   and its JSON Schema accepts the options.
 * - Each limit line has a finite value and a label.
 */
export function checkChart(definition: unknown, options: ChartCheckOptions = {}): Result<ChartDoc, DecodeError> {
  if (!isRecord(definition)) return fail([], "record", definition);
  const others = refuseOthers(definition, ["format", "title", "bind", "compute", "view", "limits"], []);
  if (others.tag === "err") return others;

  const format = fieldOf(definition, "format");
  if (format !== CHART_FORMAT) return fail(["format"], CHART_FORMAT, format);
  const title = fieldOf(definition, "title");
  if (!isName(title)) return fail(["title"], "title text", title);

  const bind = checkBinding(fieldOf(definition, "bind"), options.shapes ?? SHAPES);
  if (bind.tag === "err") return err({ ...bind.error, path: ["bind", ...bind.error.path] });

  const compute = fieldOf(definition, "compute");
  if (compute !== undefined) {
    const checked = checkCompute(compute);
    if (checked.tag === "err") return checked;
  }

  const view = checkView(fieldOf(definition, "view"), bind.value.shape, options.catalog);
  if (view.tag === "err") return view;

  const limits = fieldOf(definition, "limits");
  if (limits !== undefined) {
    const checked = checkLimits(limits);
    if (checked.tag === "err") return checked;
  }
  return ok(definition as unknown as ChartDoc);
}

/** This function gives the title of a proposed chart: the measures by the other mapped fields. A path gives its last step. */
function titleOf(shape: Shape, map: Readonly<Record<string, PartMap>>, source: Source): string {
  const measures: string[] = [];
  const others: string[] = [];
  for (const part of shape.parts) {
    const partMap = fieldOf(map, part.name) as PartMap | undefined;
    for (const field of part.fields) {
      const pointer = fieldOf(partMap?.paths, field.name);
      const sourceField = typeof pointer === "string" ? parsePointer(pointer)?.at(-1) : fieldOf(partMap?.fields, field.name);
      if (typeof sourceField !== "string") continue;
      if (field.role === "measure") measures.push(sourceField);
      else if (field.role === "time" || field.role === "dimension") others.push(sourceField);
    }
  }
  if (measures.length > 0 && others.length > 0) return `${measures.join(" and ")} by ${others.join(" and ")}`;
  return `${shape.title}: ${source.name}`;
}

/**
 * This function proposes the charts that fit a source, from the lists of its rows. Each binding of `proposeBindings`
 * gets one chart for each viewer of the catalog of the kind `chart` that accepts its shape. The best binding comes
 * first, and the viewers of one binding keep the order of the catalog. The title names the measures and the fields by
 * which they go, for example `cost by day and team`.
 *
 * A chart has no options, no formula column and no limit. A viewer whose JSON Schema refuses empty options is not in
 * the result. Each chart passes `checkChart` with the same catalog and shapes.
 */
export function proposeCharts(source: Source, fields: SourceDescription, catalog: Catalog, shapes: readonly Shape[] = SHAPES): ChartDoc[] {
  const charts: ChartDoc[] = [];
  for (const proposal of proposeBindings(fields, shapes)) {
    const shape = shapeById(proposal.shape, shapes)!;
    const bind: Binding = { source, shape: proposal.shape, map: proposal.map };
    const title = titleOf(shape, proposal.map, source);
    for (const record of list(catalog, { kind: "chart", shape: proposal.shape })) {
      if (validate(catalog, record.id, {}).some((p) => p.pointer === "/props" || p.pointer.startsWith("/props/"))) continue;
      charts.push({ format: CHART_FORMAT, title, bind, view: { viewer: record.id } });
    }
  }
  return charts;
}

/** An older chart choice of bars: a bar for each row. `x` is the column of the names, and `y` is the column of the values. */
export interface BarsChoice {
  readonly kind: "bars";
  readonly shape: "categories";
  readonly x: string;
  readonly y: string;
}

/** An older chart choice of a line over time: `x` is the date column, `y` is the value column, `series` splits the line. */
export interface LineChoice {
  readonly kind: "line";
  readonly shape: "time-series";
  readonly x: string;
  readonly y: string;
  readonly series?: string;
}

/** An older chart choice: the plain JSON of a chart that a person picks for the rows of a table. */
export type ChartChoice = BarsChoice | LineChoice;

/** The viewer id of each kind of an older choice. */
export type ChoiceViewers = Readonly<Record<ChartChoice["kind"], string>>;

/** The default viewer ids of the older choices. */
export const CHOICE_VIEWERS: ChoiceViewers = { bars: "chart.bars", line: "chart.line" };

/** The shape of each kind of an older choice, the part of its rows, and the field of the shape for each column. */
const CHOICE_SHAPES = {
  bars: { shape: "categories", part: "items", fields: { x: "name", y: "value" } },
  line: { shape: "time-series", part: "points", fields: { x: "time", y: "value", series: "series" } },
} as const;

/** The options of `chartOfChoice` and `choiceOfChart`. */
export interface ChoiceOptions {
  /** The title. The default is `<y> by <x>`. */
  readonly title?: string;
  /** The viewer id of each kind. The default is `CHOICE_VIEWERS`. */
  readonly viewers?: ChoiceViewers;
}

/** This function checks an older chart choice. The error names the path of the first bad field. */
export function checkChoice(choice: unknown): Result<ChartChoice, DecodeError> {
  if (!isRecord(choice)) return fail([], "record", choice);
  const kind = fieldOf(choice, "kind");
  if (kind !== "bars" && kind !== "line") return fail(["kind"], "bars or line", kind);
  const others = refuseOthers(choice, kind === "bars" ? ["kind", "shape", "x", "y"] : ["kind", "shape", "x", "y", "series"], []);
  if (others.tag === "err") return others;
  const shape = fieldOf(choice, "shape");
  if (shape !== CHOICE_SHAPES[kind].shape) return fail(["shape"], CHOICE_SHAPES[kind].shape, shape);
  for (const key of ["x", "y"]) {
    if (!isName(fieldOf(choice, key))) return fail([key], "name of a column", fieldOf(choice, key));
  }
  const series = fieldOf(choice, "series");
  if (series !== undefined && !isName(series)) return fail(["series"], "name of a column", series);
  return ok(choice as unknown as ChartChoice);
}

/**
 * This function changes an older chart choice into a chart document of a source. The choice keeps each value: `x`,
 * `y` and `series` become the source fields of the map, and the kind becomes the shape and the viewer. `choiceOfChart`
 * gives the same choice back. The error names the path of the first bad field of the choice, or of the document when
 * the source or the title is bad.
 */
export function chartOfChoice(choice: unknown, source: Source, options: ChoiceOptions = {}): Result<ChartDoc, DecodeError> {
  const checked = checkChoice(choice);
  if (checked.tag === "err") return checked;
  const c = checked.value;
  const spec = CHOICE_SHAPES[c.kind];
  const fields: Record<string, string> = { [spec.fields.x]: c.x, [spec.fields.y]: c.y };
  if (c.kind === "line" && c.series !== undefined) fields[CHOICE_SHAPES.line.fields.series] = c.series;
  const doc: ChartDoc = {
    format: CHART_FORMAT,
    title: options.title ?? `${c.y} by ${c.x}`,
    bind: { source, shape: spec.shape, map: { [spec.part]: { fields } } },
    view: { viewer: (options.viewers ?? CHOICE_VIEWERS)[c.kind] },
  };
  return checkChart(doc);
}

/**
 * This function gives the older chart choice of a chart document. It is the reverse of `chartOfChoice`. A document
 * that a choice cannot hold gives an error with the path of the first field that a choice does not have: a formula
 * column, a limit, options, steps, a key `from`, a path, or another shape or viewer. The title and the source are not part of
 * a choice.
 */
export function choiceOfChart(doc: ChartDoc, options: ChoiceOptions = {}): Result<ChartChoice, DecodeError> {
  const viewers = options.viewers ?? CHOICE_VIEWERS;
  const kind = doc.bind.shape === CHOICE_SHAPES.bars.shape ? "bars" : doc.bind.shape === CHOICE_SHAPES.line.shape ? "line" : undefined;
  if (kind === undefined) return fail(["bind", "shape"], `${CHOICE_SHAPES.bars.shape} or ${CHOICE_SHAPES.line.shape}`, doc.bind.shape);
  const spec = CHOICE_SHAPES[kind];
  if (doc.view.viewer !== viewers[kind]) return fail(["view", "viewer"], viewers[kind], doc.view.viewer);
  if (doc.view.options !== undefined) return fail(["view", "options"], "no options", doc.view.options);
  if ((doc.compute ?? []).length > 0) return fail(["compute"], "no formula column", doc.compute);
  if ((doc.limits ?? []).length > 0) return fail(["limits"], "no limit line", doc.limits);
  if ((doc.bind.steps ?? []).length > 0) return fail(["bind", "steps"], "no step", doc.bind.steps);
  const part = fieldOf(doc.bind.map, spec.part) as PartMap | undefined;
  if (part === undefined) return fail(["bind", "map", spec.part], "map of the part", part);
  if (part.from !== undefined) return fail(["bind", "map", spec.part, "from"], "no key from", part.from);
  if (Object.keys(part.paths ?? {}).length > 0) return fail(["bind", "map", spec.part, "paths"], "no path of a nested field", part.paths);
  const x = fieldOf(part.fields, spec.fields.x) as string;
  const y = fieldOf(part.fields, spec.fields.y) as string;
  if (kind === "bars") return ok({ kind, shape: CHOICE_SHAPES.bars.shape, x, y });
  const series = fieldOf(part.fields, CHOICE_SHAPES.line.fields.series) as string | undefined;
  return ok({ kind, shape: CHOICE_SHAPES.line.shape, x, y, ...(series === undefined ? {} : { series }) });
}
