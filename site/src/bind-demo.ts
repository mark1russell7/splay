// The source of the bindings demo: a list of rows in memory, the fields of its rows and its adapter. The panel
// (bind-panel.ts) draws it. This file has no DOM, so a test reads it.
import type { Binding, BindingProposal, Source, SourceAdapter, SourceField, SourceList, Step, StepRunner } from "@mark1russell7/splay/bind";
import { queryStep, type QueryStepProgram } from "@mark1russell7/splay/bind-query";
import * as filters from "@procedures/client/query";

/** A list of rows that tells each follower a change. It stands for a live source, for example a topic of events. */
export class RowList {
  private readonly start: readonly unknown[];
  private rows: readonly unknown[];
  private readonly followers = new Set<(rows: readonly unknown[]) => void>();

  constructor(start: readonly unknown[]) {
    this.start = start;
    this.rows = start;
  }

  /** The count of the rows. */
  get count(): number {
    return this.rows.length;
  }

  /** This function gives the rows of this moment. */
  read(): readonly unknown[] {
    return this.rows;
  }

  /** This function adds one row, and tells each follower. */
  add(row: unknown): void {
    this.set([...this.rows, row]);
  }

  /** This function puts back the rows of the start, and tells each follower. */
  reset(): void {
    this.set(this.start);
  }

  /** This function calls `emit` with the rows now and after each change. It gives the function that stops the calls. */
  follow(emit: (rows: readonly unknown[]) => void): () => void {
    this.followers.add(emit);
    emit(this.rows);
    return () => {
      this.followers.delete(emit);
    };
  }

  private set(rows: readonly unknown[]): void {
    this.rows = rows;
    for (const emit of [...this.followers]) emit(rows);
  }
}

/**
 * This function gives the adapter of the source kind `list`: the name of a source is the name of a list. A host writes
 * one such adapter for each kind of source that it has. The package has no adapter.
 */
export function listAdapter(lists: Readonly<Record<string, RowList>>): SourceAdapter {
  const find = (name: string): RowList | undefined => (Object.hasOwn(lists, name) ? lists[name] : undefined);
  const none = (name: string): string => `no list has the name ${JSON.stringify(name)}`;
  return {
    read(request) {
      const list = find(request.name);
      if (list === undefined) throw new Error(none(request.name));
      return list.read();
    },
    subscribe(request, emit, fail) {
      const list = find(request.name);
      if (list !== undefined) return list.follow(emit);
      fail(none(request.name));
      return () => {};
    },
  };
}

/** The source of the demo, as data. */
export const VISITS: Source = { kind: "list", name: "visits" };

/** The fields of a row of the source. */
export const VISIT_FIELDS: readonly SourceField[] = [
  { name: "day", kind: "time", role: "time" },
  { name: "visits", kind: "number", role: "measure" },
  { name: "weekday", kind: "text", role: "label" },
];

/** The list of the source: many rows with the fields above. `proposeBindings` reads only this list. */
export const VISIT_LIST: SourceList = { rows: "many", fields: VISIT_FIELDS };

/**
 * This function gives the width of a drawing in a figure of the panel, from the width of the box of the figures. A
 * figure has a border of 1 px and a padding of 12 px at each side. The drawing fills its figure and is not narrower
 * than 240 px. With no width, the function uses the width of a narrow page.
 */
export const drawWidth = (boxWidth: number): number => Math.max(240, (boxWidth || 506) - 26);

const DAY = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 10, 30, 12);
const COUNTS = [120, 135, 128, 160, 149, 90, 84];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** This function gives the row of the day `index`. The demo uses no clock and no random number. */
export function visitRow(index: number): { day: string; visits: number; weekday: string } {
  const week = Math.floor(index / 7);
  const name = WEEKDAYS[index % 7]!;
  return { day: new Date(FIRST_DAY + index * DAY).toISOString().replace(".000Z", "Z"), visits: COUNTS[index % 7]! + week * 11, weekday: week === 0 ? name : `${name} ${week + 1}` };
}

/** This function gives the row of the day `index` with a count that is not a number, to show a mismatch. */
export const badVisitRow = (index: number): unknown => ({ ...visitRow(index), visits: "many" });

/** The rows of the start: the five work days of one week. */
export const VISIT_ROWS: readonly unknown[] = [0, 1, 2, 3, 4].map(visitRow);

/**
 * The filter step of the demo: a query over the rows of the source. It keeps the days with the least count of visits
 * that the page state names, or with more. With `least` as `null`, it keeps each day.
 */
const LEAST_PROGRAM = {
  columns: [
    { name: "day", type: "text" },
    { name: "visits", type: "number" },
    { name: "weekday", type: "text" },
  ],
  query: { format: "query/1", from: { table: "rows" }, where: { "rows.visits": { $gte: { $state: "least" } } } },
} satisfies QueryStepProgram;
export const LEAST_STEP: Step = { program: LEAST_PROGRAM, limit: 100, budgetMs: 200 };

/** The values of the field `least` of the page state that the panel offers. */
export const LEAST_VALUES: readonly (number | null)[] = [null, 130, 150];

/** The step runner of the page: the queries of `query/1`, with the filter language of the collections. */
export const runStep: StepRunner = queryStep({ filters });

/** This function gives the binding of a proposal: the source, the shape and the map of the proposal, and the steps. */
export const bindingOf = (source: Source, proposal: BindingProposal, steps: readonly Step[] = []): Binding => ({
  source,
  shape: proposal.shape,
  map: proposal.map,
  ...(steps.length === 0 ? {} : { steps }),
});
