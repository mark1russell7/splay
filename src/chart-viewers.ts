/**
 * The component records of the usual viewers of a chart document: the line, the bars, the lanes, the matrix and the ranges.
 * The host draws them with its own charts and names the module of each one. `proposeCharts` of the entry `/chart` reads the
 * records, so a chart builder offers only a chart that the host can draw. The entry has no DOM, no I/O and no dependency at run time.
 *
 * - The ids of the line and the bars are the ids of `CHOICE_VIEWERS`. Thus an older choice and a new document name the same viewer.
 * - The JSON Schema of a viewer refuses each option that it does not know, so a chart does not drop an option without a word.
 * - `chart.ranges` must have the names of its columns, so `proposeCharts` does not offer it.
 */

import type { Catalog, ComponentRecord, JsonSchema, ModuleAddress } from "./catalog.js";

const TEXT: JsonSchema = { type: "string", minLength: 1 };
const options = (properties: Readonly<Record<string, JsonSchema>> = {}, required: readonly string[] = []): JsonSchema => ({ type: "object", additionalProperties: false, required, properties });
/** A vertical line at one time, with its label. */
const MARK = options({ time: TEXT, label: TEXT }, ["time", "label"]);

const POINTS = { points: [{ time: "2026-12-01", value: 3 }, { time: "2026-12-02", value: 5 }] };
const ITEMS = { items: [{ name: "Open", value: 12 }, { name: "Closed", value: 4 }] };
const SPANS = { spans: [{ lane: "Design", start: "2026-12-01", end: "2026-12-03", label: "Estimate" }, { lane: "Build", start: "2026-12-03", end: "2026-12-08" }] };
const CELLS = { cells: [{ row: "North", column: "09:00", value: 4 }, { row: "North", column: "10:00", value: 0 }] };
const RANGES = { rows: [{ region: "North", share: 0.4, low: 0.2, high: 0.6, target: 0.5 }] };
const RANGE_NAMES = { name: "region", value: "share", low: "low", high: "high", target: "target" };

const VIEWERS = [
  {
    id: "chart.line",
    title: "Line over time",
    hint: "One line over time for each series.",
    icon: ["M4 18l6-8 4 4 6-9"],
    accepts: [{ shape: "time-series" }],
    // `mark` is a vertical line at one time. `dashed` has the names of the series with a dashed line. `start` is the start of the value axis:
    // zero with no option, and the least value of the chart with `data`.
    props: options({ mark: MARK, dashed: { type: "array", items: TEXT }, start: { enum: ["zero", "data"] } }),
    fits: [{ words: ["trend", "time", "day"], weight: 2 }],
    preview: { props: {}, rows: POINTS },
    tests: {
      fit: [{ props: {}, rows: POINTS }, { props: { mark: { time: "2026-12-02", label: "today" }, dashed: ["Plan"], start: "data" }, rows: POINTS }],
      misfit: [{ props: { size: 2 }, rows: POINTS, field: "/props/size" }],
    },
  },
  {
    id: "chart.bars",
    title: "Bars",
    hint: "One bar for each name.",
    icon: ["M4 20V10", "M10 20V4", "M16 20v-7"],
    accepts: [{ shape: "categories" }],
    props: options(),
    fits: [{ words: ["count", "compare", "share"], weight: 2 }],
    preview: { props: {}, rows: ITEMS },
    tests: { fit: [{ props: {}, rows: ITEMS }], misfit: [{ props: { size: 2 }, rows: ITEMS, field: "/props/size" }] },
  },
  {
    id: "chart.lanes",
    title: "Windows of time",
    hint: "One lane for each name, with its windows of time.",
    icon: ["M4 6h8", "M9 12h9", "M6 18h6"],
    accepts: [{ shape: "lanes" }],
    props: options({ mark: MARK }),
    fits: [{ words: ["timeline", "milestone", "window"], weight: 2 }],
    preview: { props: {}, rows: SPANS },
    tests: {
      fit: [{ props: { mark: { time: "2026-12-01", label: "today" } }, rows: SPANS }],
      misfit: [{ props: { mark: { label: "today" } }, rows: SPANS, field: "/props/mark/time" }],
    },
  },
  {
    id: "chart.matrix",
    title: "Heat map",
    hint: "One cell for each pair of a row and a column. A darker cell has a larger value.",
    icon: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
    accepts: [{ shape: "matrix" }],
    props: options(),
    fits: [{ words: ["heat", "hour", "each"], weight: 2 }],
    preview: { props: {}, rows: CELLS },
    tests: { fit: [{ props: {}, rows: CELLS }], misfit: [{ props: { size: 2 }, rows: CELLS, field: "/props/size" }] },
  },
  {
    id: "chart.ranges",
    title: "Values with a range and a target",
    hint: "One row for each name: its value, the range of the value and its target.",
    icon: ["M4 7h16", "M9 5v4", "M4 16h12", "M13 14v4"],
    accepts: [{ shape: "table" }],
    // Each option is the column of one part of a row. `note` is the column of the words of a row, and `unit` is the format of the values.
    props: options({ name: TEXT, value: TEXT, low: TEXT, high: TEXT, target: TEXT, note: TEXT, unit: { enum: ["number", "percent"] } }, ["name", "value", "low", "high", "target"]),
    fits: [{ words: ["target", "interval", "range"], weight: 2 }],
    preview: { props: RANGE_NAMES, rows: RANGES },
    tests: { fit: [{ props: RANGE_NAMES, rows: RANGES }], misfit: [{ props: { ...RANGE_NAMES, unit: "miles" }, rows: RANGES, field: "/props/unit" }] },
  },
] as const satisfies readonly Partial<ComponentRecord>[];

/** The id of a viewer of this entry. */
export type ChartViewerId = "chart.line" | "chart.bars" | "chart.lanes" | "chart.matrix" | "chart.ranges";

/** The ids of the viewers, in the order of a form: the line first, because a date column comes first. */
export const CHART_VIEWER_IDS: readonly ChartViewerId[] = VIEWERS.map(({ id }) => id);

/**
 * This function gives the records of the viewers that the host draws, in the order of `CHART_VIEWER_IDS`.
 * `modules` names the module of each viewer. A viewer with no module has no record, and an id that is not in the list is refused.
 */
export function chartViewers(modules: Readonly<Partial<Record<ChartViewerId, ModuleAddress>>>): Catalog {
  const strange = Object.keys(modules).find((id) => !(CHART_VIEWER_IDS as readonly string[]).includes(id));
  if (strange !== undefined) throw new RangeError(`There is no chart viewer ${strange}. The viewers are ${CHART_VIEWER_IDS.join(", ")}.`);
  return VIEWERS.flatMap((viewer, index): ComponentRecord[] => {
    const module = modules[viewer.id];
    return module === undefined ? [] : [{ ...viewer, version: "1.0.0", kind: "chart", places: ["page"], layer: "chart", order: (index + 1) * 10, actions: [], module }];
  });
}
