/**
 * The step runner for the query language `query/1` of `@mark1russell7/coeval`. The program of a step is data: the
 * columns of the source rows, and a query over the table `rows`. Thus a binding can filter, sort and group its rows
 * with no code of the host. `queryStep` gives the runner for the option `runStep` of the entry `/bind`, and
 * `checkQueryStep` checks a program with no rows.
 *
 * A condition of the query can read a field of the page state with `{ $state: name }`. A field with the value `null`
 * has no condition, so a page with nothing picked shows each row.
 *
 * This entry needs the optional peer dependency `@mark1russell7/coeval`. The filter language is an input: a host gives
 * the module `@procedures/client/query`. Each evaluation makes one span, `coeval.query.evaluate`. The evaluator makes
 * it, so this entry has no telemetry code. The span has counts only, and no name or value of a row.
 */

import {
  QUERY_COLUMN_TYPES,
  checkQuery,
  evaluateQuery,
  parseQuery,
  type FilterLanguage,
  type QueryBody,
  type QueryColumn,
  type QueryColumnType,
  type QueryDocument,
  type QueryProblem,
} from "@mark1russell7/coeval/query";
import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, formatPointer, isRecord, kindOf, type Fields, type Path } from "@mark1russell7/optional/read";
import type { StepRunner } from "./bind.js";
import { isName, refuseOthers } from "./fields.js";

export type { FilterLanguage, QueryColumn, QueryColumnType, QueryProblem } from "@mark1russell7/coeval/query";

/** The id of the table that the query of a step reads: the source rows of the part, or the rows of the step before. */
export const STEP_TABLE = "rows";

/** A column of the source rows of a step: the name of a field of each row, and its type. */
export interface QueryStepColumn {
  /** The name of the field: a letter, and then up to 39 letters, digits and `_`. */
  readonly name: string;
  /** The type of the field in `query/1`. A cell with a value of another type has no value. */
  readonly type: QueryColumnType;
}

/** The program of a query step. */
export interface QueryStepProgram {
  /** The columns of the rows that the query can read. With them, a check needs no rows. */
  readonly columns: readonly QueryStepColumn[];
  /**
   * A `query/1` document that reads only the table `rows`. The operand of a column condition of `where` can be
   * `{ $state: name }`, a field of the page state. The document has a `limit` only for a "top N": the row limit of a
   * step is the field `limit` of the step.
   */
  readonly query: Fields;
}

/** A program that passed its check, and the columns of the rows that it gives. The map of the binding reads their names. */
export interface CheckedQueryStep {
  /** The program. */
  readonly program: QueryStepProgram;
  /** The columns of the result, with no prefix `rows.`. */
  readonly columns: readonly QueryColumn[];
}

/** The options of `queryStep`. */
export interface QueryStepOptions {
  /** The filter language of `where` and `having`. A host gives the module `@procedures/client/query`. */
  readonly filters: FilterLanguage;
  /** The clock of the time budget, in milliseconds. The default is `performance.now`. */
  readonly now?: () => number;
}

type Problems = readonly QueryProblem[];
const COLUMN_NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const LOGICAL: readonly string[] = ["$and", "$or", "$nor"];
const PREFIX = `${STEP_TABLE}.`;
const problem = (path: Path, text: string): QueryProblem => ({ path: formatPointer(path.map(String)), problem: text });
const refuse = (path: Path, text: string): Result<never, Problems> => err([problem(path, text)]);
/** This function puts the problems of a query document below the field `query` of the program. */
const inQuery = (problems: Problems): Problems => problems.map((one) => ({ ...one, path: `/query${one.path}` }));

/**
 * The answer for one reference: `{ operand }` gives the new operand, `{ drop }` removes the condition, and `{ wrong }`
 * is the text of a problem. `operator` is the operator of the condition, or `undefined` for a plain value.
 */
type Answer = { readonly operand: unknown; readonly operator?: string } | { readonly drop: true } | { readonly wrong: string };
type Answers = (name: string, operator: string | undefined) => Answer;

const isReference = (value: unknown): value is Fields => isRecord(value) && Object.hasOwn(value, "$state");
const REFERENCE = 'a reference is { "$state": name } with the name of a field of the page state and no other key.';
const PLACE = '"$state" is good only as the operand of a column condition of "where", for example { "rows.site": { "$eq": { "$state": "site" } } }.';

/** The walk of the filters of one document. It puts the answer of each reference into a copy of the filter. */
class References {
  readonly problems: QueryProblem[] = [];
  private readonly answers: Answers;

  constructor(answers: Answers) {
    this.answers = answers;
  }

  private answer(reference: Fields, operator: string | undefined, path: Path): Answer {
    const name = fieldOf(reference, "$state");
    const answer: Answer = Object.keys(reference).length === 1 && isName(name) ? this.answers(name, operator) : { wrong: REFERENCE };
    if ("wrong" in answer) this.problems.push(problem(path, answer.wrong));
    return answer;
  }

  /** This function gives the condition of one column with its answers, or `undefined` when no condition stays. */
  private condition(condition: unknown, path: Path): unknown {
    if (isReference(condition)) {
      const answer = this.answer(condition, undefined, path);
      return "operand" in answer ? answer.operand : undefined;
    }
    if (!isRecord(condition)) return condition;
    const kept: [string, unknown][] = [];
    for (const [operator, operand] of Object.entries(condition)) {
      const at = [...path, operator];
      if (operator === "$not" && !isReference(operand)) {
        const inner = this.condition(operand, at);
        if (inner !== undefined) kept.push([operator, inner]);
      } else if (isReference(operand) && operator !== "$not") {
        const answer = this.answer(operand, operator, at);
        // An answer with another operator does not replace that operator of the document.
        if ("operand" in answer && !(answer.operator !== undefined && Object.hasOwn(condition, answer.operator))) kept.push([answer.operator ?? operator, answer.operand]);
      } else kept.push([operator, operand]);
    }
    return kept.length === 0 && Object.keys(condition).length > 0 ? undefined : Object.fromEntries(kept);
  }

  /** This function gives a filter with its answers, or `undefined` when no condition stays. A filter `{}` stays. */
  filter(filter: unknown, path: Path): unknown {
    if (!isRecord(filter) || isReference(filter)) return filter;
    const kept: [string, unknown][] = [];
    for (const [key, value] of Object.entries(filter)) {
      const at = [...path, key];
      if (LOGICAL.includes(key) && Array.isArray(value)) {
        const members = value.map((one, i) => this.filter(one, [...at, i])).filter((one) => one !== undefined);
        if (members.length > 0 || value.length === 0) kept.push([key, members]);
      } else {
        const condition = this.condition(value, at);
        if (condition !== undefined) kept.push([key, condition]);
      }
    }
    return kept.length === 0 && Object.keys(filter).length > 0 ? undefined : Object.fromEntries(kept);
  }

  /** This function gives one query with the answers in its `where`. */
  body<T extends QueryBody>(body: T, path: Path): T {
    if (body.where === undefined) return body;
    const { where, ...rest } = body;
    const filter = this.filter(where, [...path, "where"]);
    return (filter === undefined ? rest : { ...rest, where: filter }) as T;
  }
}

/** This function gives the path of the first record with the key `$state`, or `undefined`. */
function referenceIn(value: unknown, path: Path): Path | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (Object.hasOwn(value, "$state")) return path;
  for (const [key, inner] of Object.entries(value)) {
    const found = referenceIn(inner, [...path, key]);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** This function checks the form of a program: its fields and its columns. */
function readProgram(program: unknown): Result<QueryStepProgram, Problems> {
  if (!isRecord(program)) return refuse([], "a program is a record with the fields columns and query.");
  const others = refuseOthers(program, ["columns", "query"], []);
  if (others.tag === "err") return refuse(others.error.path, "a program has only the fields columns and query. Remove this one.");
  const columns = fieldOf(program, "columns");
  if (!Array.isArray(columns) || columns.length === 0) return refuse(["columns"], "give a list of one column or more.");
  const names = new Set<string>();
  for (let i = 0; i < columns.length; i++) {
    const column: unknown = columns[i];
    if (!isRecord(column)) return refuse(["columns", i], "give a record with the fields name and type.");
    const extra = refuseOthers(column, ["name", "type"], ["columns", i]);
    if (extra.tag === "err") return refuse(extra.error.path, "a column has only the fields name and type. Remove this one.");
    const name = fieldOf(column, "name");
    if (typeof name !== "string" || !COLUMN_NAME.test(name)) return refuse(["columns", i, "name"], "give the name of a field of the rows: a letter, and then up to 39 letters, digits and _.");
    if (names.has(name)) return refuse(["columns", i, "name"], `the program has the column "${name}" two times. Remove one.`);
    names.add(name);
    if (!QUERY_COLUMN_TYPES.some((type) => type === fieldOf(column, "type"))) return refuse(["columns", i, "type"], `give one of ${QUERY_COLUMN_TYPES.join(", ")}.`);
  }
  if (!isRecord(fieldOf(program, "query"))) return refuse(["query"], "give a query/1 document.");
  return ok(program as unknown as QueryStepProgram);
}

/** This function refuses a computed column or a total with the name of an input column: the map cannot tell the two apart. */
function takenNames(body: QueryBody, columns: readonly QueryStepColumn[], path: Path): Problems {
  const own = [
    ...(body.compute ?? []).map((one, i) => [one.as, ["compute", i, "as"]] as const),
    ...(body.group?.totals ?? []).map((one, i) => [one.as, ["group", "totals", i, "as"]] as const),
    ...(body.group?.compute ?? []).map((one, i) => [one.as, ["group", "compute", i, "as"]] as const),
  ];
  return own.filter(([name]) => columns.some((column) => column.name === name)).map(([name, at]) => problem([...path, ...at], `the rows have the column "${name}". Give this column another name.`));
}

/** This function gives the query of a program with an answer for each reference. A problem has its path in the program. */
function openQuery(program: QueryStepProgram, answers: Answers): Result<QueryDocument, Problems> {
  const parsed = parseQuery(program.query);
  if (!parsed.ok) return err(inQuery(parsed.problems));
  const document = parsed.query;
  const sets = document.sets ?? [];
  const taken = [takenNames(document, program.columns, ["query"]), ...sets.map((set, i) => takenNames(set.query, program.columns, ["query", "sets", i, "query"]))].flat();
  if (taken.length > 0) return err(taken);

  const references = new References(answers);
  const first = references.body(document, ["query"]);
  const query: QueryDocument = document.sets === undefined ? first : { ...first, sets: sets.map((set, i) => ({ ...set, query: references.body(set.query, ["query", "sets", i, "query"]) })) };
  if (references.problems.length > 0) return err(references.problems);
  // Each reference of a good place has its answer now, so a reference that stays has a bad place.
  const misplaced = referenceIn(query, ["query"]);
  return misplaced === undefined ? ok(query) : refuse(misplaced, PLACE);
}

/** This function gives the name of a column of the result with no prefix `rows.`. */
const plainName = (name: string): string => (name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name);

/** This function gives the columns of the result with their plain names. It refuses two columns with one name. */
function plainColumns(columns: readonly QueryColumn[]): Result<readonly QueryColumn[], Problems> {
  const plain = columns.map(({ name, type }) => ({ name: plainName(name), type }));
  const twice = plain.find((column, i) => plain.findIndex((one) => one.name === column.name) !== i);
  return twice === undefined ? ok(plain) : refuse(["query"], `the result has the column "${twice.name}" two times. Give one of them another name with "as" in "select".`);
}

/**
 * The answers of a check with no page state. Each one is an operand that agrees with each type, so the check finds a bad
 * column and a bad operator. An operator of an order takes no `null`, so its place gets `$eq`.
 */
const standIn: Answers = (_name, operator) => {
  if (operator === "$in" || operator === "$nin") return { operand: [] };
  if (operator === "$exists") return { operand: true };
  return operator === "$gt" || operator === "$gte" || operator === "$lt" || operator === "$lte" ? { operand: null, operator: "$eq" } : { operand: null };
};

/**
 * This function checks the program of a query step with no rows and no page state. It gives the columns of the result, so
 * a page builder can offer them for the map. An error is a list of problems, each with its path in the program as a JSON
 * Pointer. The rules:
 *
 * - The program has only the fields `columns` and `query`. Each column has a name and a type of `query/1`.
 * - The query passes the check of `query/1` against these columns. It reads no table other than `rows`.
 * - No computed column and no total has the name of an input column, and no two columns of the result have one name.
 * - A reference `{ $state: name }` is only the operand of a column condition of `where`.
 *
 * The type of a state value is not known here. The runner examines it.
 */
export function checkQueryStep(program: unknown, filters: FilterLanguage): Result<CheckedQueryStep, readonly QueryProblem[]> {
  const read = readProgram(program);
  if (read.tag === "err") return read;
  const query = openQuery(read.value, standIn);
  if (query.tag === "err") return query;
  const checked = checkQuery(query.value, new Map([[STEP_TABLE, read.value.columns]]), filters);
  if (!checked.ok) return err(inQuery(checked.problems));
  const columns = plainColumns(checked.columns);
  return columns.tag === "err" ? columns : ok({ program: read.value, columns: columns.value });
}

/** This function tells if a state value can be an operand. A record is not good, because its keys can be operators. */
const isOperand = (value: unknown): boolean => ["string", "number", "boolean"].includes(typeof value) || (Array.isArray(value) && value.every((one) => one === null || (typeof one !== "object" && isOperand(one))));

/** This function gives the answers from a page state. */
const fromState = (state: Fields): Answers => (name) => {
  const value = fieldOf(state, name);
  if (value === undefined) return { wrong: `the page state has no field ${JSON.stringify(name)}.` };
  if (value === null) return { drop: true };
  return isOperand(value) ? { operand: value } : { wrong: `the field ${JSON.stringify(name)} of the page state is not a text, a number, true, false or a list of these. It is of the kind ${kindOf(value)}.` };
};

/** The clock of the platform: each browser and Node.js have it. This package has no types of a platform. */
const monotonicNow = (): number => (globalThis as unknown as { readonly performance: { readonly now: () => number } }).performance.now();

/** This function gives the text of the problems of a program: one line for each problem, with its path first. */
export function queryProblemsText(problems: readonly QueryProblem[]): string {
  return problems.map(({ path, problem: text }) => (path === "" ? text : `${path}: ${text}`)).join("\n");
}

/**
 * This function gives a step runner for the option `runStep` of the entry `/bind`. The program of each step is a
 * `QueryStepProgram`. The runner does these steps in order:
 *
 * 1. It puts the page state into the conditions of `where`. A field with the value `null` removes its condition. A field
 *    that the state does not have is an error.
 * 2. It evaluates the query on the rows of the step. The clock stops it after `budgetMs` of the step. The evaluator stops
 *    a query with more than 10,000 rows.
 * 3. It gives the rows of the result. The name of a column has no prefix `rows.`, and a cell with no value has no field.
 *
 * An error is the text of the problems, each with its path in the program. `bindRows` gives it as the `cause` of an error
 * of the stage `step`.
 */
export function queryStep(options: QueryStepOptions): StepRunner {
  const now = options.now ?? monotonicNow;
  const fail = (problems: Problems): Result<never, string> => err(queryProblemsText(problems));
  return (step, rows, context) => {
    const start = now();
    const program = readProgram(step.program);
    if (program.tag === "err") return fail(program.error);
    const query = openQuery(program.value, fromState(context.state));
    if (query.tag === "err") return fail(query.error);
    const bad = rows.findIndex((row) => !isRecord(row));
    if (bad !== -1) return err(`row ${bad} is not a record.`);

    const { budgetMs } = step;
    const table = { fields: program.value.columns, rows: rows.map((row, i) => ({ id: String(i), values: row as Fields })) };
    const result = evaluateQuery(query.value, new Map([[STEP_TABLE, table]]), options.filters, budgetMs === undefined ? {} : { expired: () => now() - start > budgetMs });
    // A problem of a limit is not a problem of a place in the document.
    if (!result.ok) return fail(result.stopped === undefined ? inQuery(result.problems) : result.problems);
    const columns = plainColumns(result.columns);
    if (columns.tag === "err") return fail(columns.error);
    return ok(result.rows.map((row) => Object.fromEntries(Object.entries(row).filter(([, cell]) => cell !== null).map(([name, cell]) => [plainName(name), cell]))));
  };
}
