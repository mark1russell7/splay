/**
 * The source kind `live` of the bindings: a part of a page follows the rows of a table with a small config. The config
 * is data: the table, the conditions, the order, the limit and the transport. `liveBinding` makes a binding from a config
 * and a map of the fields. `liveAdapter` gives the adapter of the kind for the entry `/bind`.
 *
 * This entry opens no connection and applies no change. The host gives one function, `LiveOpen`, that follows a query and
 * gives its rows. `pageApiOpen` makes that function from a page API with `collection(...).onSnapshot(...)`. The spans and
 * the counts of a session are in the client of the host, so this entry has no telemetry code. The one dependency is
 * `@mark1russell7/optional`.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { fieldOf, isPlainObject, isRecord, kindOf, pathText, type DecodeError, type Path } from "@mark1russell7/optional/read";
import { checkBinding, type Arg, type Binding, type PartMap, type Source, type SourceAdapter, type SourceRequest, type Step } from "./bind.js";
import { isName, refuseOthers } from "./fields.js";
import type { Shape } from "./shapes.js";

/** The kind of a live source. It is the key of the adapter in the adapters of the host. */
export const LIVE_KIND = "live";

/** The operators of a condition: the operators of the page API `where(field, operator, value)`. */
export const LIVE_OPERATORS = ["==", "!=", "<", "<=", ">", ">=", "in", "not-in", "array-contains", "array-contains-any"] as const;

/** An operator of a condition. */
export type LiveOperator = (typeof LIVE_OPERATORS)[number];

/** The transports of a live query. */
export const LIVE_TRANSPORTS = ["websocket", "http-stream", "long-poll", "poll"] as const;

/** A transport of a live query. */
export type LiveTransport = (typeof LIVE_TRANSPORTS)[number];

/** The transports of `auto`, in the order in which a host tries them: a WebSocket, then an HTTP stream, then a poll. */
export const AUTO_TRANSPORTS: readonly LiveTransport[] = ["websocket", "http-stream", "poll"];

/** A condition of a live source. A row is in the query when each condition is true for it. */
export interface LiveCondition {
  /** The name of the field of a row. */
  readonly field: string;
  /** The operator. */
  readonly op: LiveOperator;
  /**
   * The value: a JSON literal, or a reference to the page state or to an event. A reference with the value `null` removes
   * the condition, so a page with nothing picked follows each row. The literal `null` is not a value.
   */
  readonly value: Arg;
}

/** The order of the rows of a live source. */
export interface LiveOrder {
  /** The name of the field of a row. */
  readonly field: string;
  /** The direction. The default is `asc`. */
  readonly direction?: "asc" | "desc";
}

/** The config of a live source. */
export interface LiveConfig {
  /** The table, or the path of the collection. */
  readonly table: string;
  /** The conditions. With none, each row is in the query. */
  readonly where?: readonly LiveCondition[];
  /** The order of the rows. */
  readonly order?: LiveOrder;
  /** The largest count of rows: an integer of 1 or more. */
  readonly limit?: number;
  /** The transport. The default is `auto`: the host tries `AUTO_TRANSPORTS` in their order. */
  readonly transport?: "auto" | LiveTransport;
}

/** The config of a live binding: the live source, the shape, the map of each part and the steps. */
export interface LiveBindingConfig extends LiveConfig {
  /** The id of the shape. */
  readonly shape: string;
  /** The map of each part of the shape. */
  readonly map: Readonly<Record<string, PartMap>>;
  /** The steps of the binding. */
  readonly steps?: readonly Step[];
}

/** A live query with its values: a host opens it. */
export interface LiveQuery {
  /** The table, or the path of the collection. */
  readonly table: string;
  /** The conditions, each with its value. A condition whose reference gave `null` is not in the list. */
  readonly where: readonly { readonly field: string; readonly op: LiveOperator; readonly value: unknown }[];
  /** The order of the rows. */
  readonly order?: { readonly field: string; readonly direction: "asc" | "desc" };
  /** The largest count of rows. */
  readonly limit?: number;
  /** The transports that the host can use, in the order in which it tries them. A config with one transport gives a list of one. */
  readonly transports: readonly LiveTransport[];
}

/**
 * The function of a host that follows a live query. It calls `onRows` with all the rows of the query, in their order, at
 * the start and after each change. It calls `onError` when the query fails. It gives the function that stops it.
 */
export type LiveOpen = (query: LiveQuery, onRows: (rows: readonly unknown[]) => void, onError: (cause: unknown) => void) => () => void;

const LIST_OPERATORS: readonly string[] = ["in", "not-in", "array-contains-any"];
const TRANSPORT_NAMES: readonly string[] = ["auto", ...LIVE_TRANSPORTS];
const fail = (path: Path, expected: string, value: unknown): Result<never, DecodeError> => err({ path, expected, found: kindOf(value) });
const isReference = (value: unknown): boolean => isPlainObject(value) && Object.keys(value).some((key) => key.startsWith("$"));

/**
 * This function reads the arguments of a live source. `resolved` tells if each reference has its value. Then a condition
 * with the value `null` goes, because the check of the document refuses the literal `null`.
 */
function readQuery(table: string, args: unknown, at: Path, resolved: boolean): Result<LiveQuery, DecodeError> {
  if (!isRecord(args)) return fail(at, "record of arguments", args);
  const others = refuseOthers(args, ["where", "order", "limit", "transport"], at);
  if (others.tag === "err") return others;

  const where: { field: string; op: LiveOperator; value: unknown }[] = [];
  const conditions = fieldOf(args, "where") ?? [];
  if (!Array.isArray(conditions)) return fail([...at, "where"], "list of conditions", conditions);
  for (let i = 0; i < conditions.length; i++) {
    const condition: unknown = conditions[i];
    const here: Path = [...at, "where", i];
    if (!isRecord(condition)) return fail(here, "condition { field, op, value }", condition);
    const extra = refuseOthers(condition, ["field", "op", "value"], here);
    if (extra.tag === "err") return extra;
    const field = fieldOf(condition, "field");
    if (!isName(field)) return fail([...here, "field"], "name of a field", field);
    const op = LIVE_OPERATORS.find((one) => one === fieldOf(condition, "op"));
    if (op === undefined) return fail([...here, "op"], `operator: ${LIVE_OPERATORS.join(", ")}`, fieldOf(condition, "op"));
    const value = fieldOf(condition, "value");
    if (resolved && value === null) continue;
    if (value === undefined || value === null) return fail([...here, "value"], "value other than null, or a reference", value);
    const open = !resolved && isReference(value);
    if (LIST_OPERATORS.includes(op) && !open && !Array.isArray(value)) return fail([...here, "value"], `list of values for the operator ${op}`, value);
    where.push({ field, op, value });
  }

  const order = fieldOf(args, "order");
  if (order !== undefined) {
    if (!isRecord(order)) return fail([...at, "order"], "order { field, direction }", order);
    const extra = refuseOthers(order, ["field", "direction"], [...at, "order"]);
    if (extra.tag === "err") return extra;
    if (!isName(fieldOf(order, "field"))) return fail([...at, "order", "field"], "name of a field", fieldOf(order, "field"));
    const direction = fieldOf(order, "direction");
    if (direction !== undefined && direction !== "asc" && direction !== "desc") return fail([...at, "order", "direction"], "asc or desc", direction);
  }
  const limit = fieldOf(args, "limit");
  if (limit !== undefined && !(Number.isInteger(limit) && (limit as number) >= 1)) return fail([...at, "limit"], "integer of 1 or more", limit);
  const transport = fieldOf(args, "transport") ?? "auto";
  if (typeof transport !== "string" || !TRANSPORT_NAMES.includes(transport)) return fail([...at, "transport"], `transport: ${TRANSPORT_NAMES.join(", ")}`, transport);
  return ok({
    table,
    where,
    ...(order === undefined ? {} : { order: { field: (order as unknown as LiveOrder).field, direction: (order as unknown as LiveOrder).direction ?? "asc" } }),
    ...(limit === undefined ? {} : { limit: limit as number }),
    transports: transport === "auto" ? AUTO_TRANSPORTS : [transport as LiveTransport],
  });
}

/**
 * This function makes the binding of a live config, and checks it. An error names the path in the binding, for example
 * `["source", "args", "where", 0, "op"]`. `checkBinding` checks the shape, the map and the steps.
 */
export function liveBinding(config: LiveBindingConfig, shapes?: readonly Shape[]): Result<Binding, DecodeError> {
  const { table, shape, map, steps, ...rest } = config;
  // A field with the value `undefined` is an absent field, as in JSON.
  const args = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)) as unknown as NonNullable<Source["args"]>;
  const checked = checkBinding({ source: { kind: LIVE_KIND, name: table, args }, shape, map, ...(steps === undefined ? {} : { steps }) }, shapes);
  if (checked.tag === "err") return checked;
  const live = checkLiveSource(checked.value.source);
  return live.tag === "err" ? err({ ...live.error, path: ["source", ...live.error.path] }) : checked;
}

/**
 * This function checks the arguments of a live source, before each reference has its value. `checkBinding` does not know
 * the arguments of a kind, so a builder uses this check for a source of the kind `live`. The error names the path in the
 * source. The rules:
 *
 * - The arguments are only `where`, `order`, `limit` and `transport`.
 * - A condition has a field, an operator of `LIVE_OPERATORS` and a value. The value is a list for `in`, `not-in` and
 *   `array-contains-any`. It is not the literal `null`.
 */
export function checkLiveSource(source: Source): Result<Source, DecodeError> {
  if (source.kind !== LIVE_KIND) return fail(["kind"], `the kind ${LIVE_KIND}`, source.kind);
  const read = readQuery(source.name, source.args ?? {}, ["args"], false);
  return read.tag === "err" ? read : ok(source);
}

/**
 * This function gives the live query of a request. Each reference of the request has its value, and a condition with the
 * value `null` goes. The error names the path in the source.
 */
export function liveQueryOf(request: SourceRequest): Result<LiveQuery, DecodeError> {
  return readQuery(request.name, request.args, ["args"], true);
}

/**
 * This function gives the adapter of the kind `live` for the options of `bindOnce` and `bindLive`. `open` is the function
 * of the host that follows a query. `bindLive` follows the query until its stop. `bindOnce` takes the first rows, and then
 * stops the query.
 */
export function liveAdapter(open: LiveOpen): SourceAdapter {
  const subscribe = (request: SourceRequest, emit: (output: unknown) => void, failed: (cause: unknown) => void): (() => void) => {
    const query = liveQueryOf(request);
    if (query.tag === "ok") return open(query.value, emit, failed);
    failed(`the live source is bad at ${pathText(query.error.path)}: expected ${query.error.expected}, found ${query.error.found}`);
    return () => {};
  };
  return {
    subscribe,
    read: (request) =>
      new Promise((resolve, reject) => {
        // The first rows can come before `subscribe` gives its stop.
        let stop: (() => void) | undefined;
        let ended = false;
        const end = (): void => {
          ended = true;
          stop?.();
        };
        stop = subscribe(
          request,
          (rows) => {
            if (ended) return;
            resolve(rows);
            end();
          },
          (cause) => {
            if (ended) return;
            reject(cause);
            end();
          },
        );
        if (ended) stop();
      }),
  };
}

/** One document of a snapshot of a page API. */
export interface LiveDocument {
  /** The id of the document. */
  readonly id: string;
  /** This method gives the fields of the document. */
  data(): unknown;
}

/** A query of a page API. Each method gives a new query. */
export interface LivePageQuery {
  /** This method adds a condition. */
  where(field: string, op: string, value: unknown): LivePageQuery;
  /** This method sets the order. */
  orderBy(field: string, direction?: "asc" | "desc"): LivePageQuery;
  /** This method sets the largest count of rows. */
  limit(count: number): LivePageQuery;
  /** This method follows the query. It gives the function that stops it. */
  onSnapshot(next: (snapshot: { readonly docs: readonly LiveDocument[] }) => void, error?: (cause: unknown) => void): () => void;
}

/** A page API with collections of documents. */
export interface LivePageApi {
  /** This method gives the query of each document of a collection. */
  collection(path: string): LivePageQuery;
}

/**
 * This function gives the `LiveOpen` of a page API, for example the object `db` of a page. A row has the fields of its
 * document, and the id of the document in the field `id`. The page API selects its transport, so a source that names one
 * transport is an error.
 */
export function pageApiOpen(api: LivePageApi): LiveOpen {
  return (query, onRows, onError) => {
    if (query.transports.length === 1) {
      onError(`the page API selects its transport. Use the transport "auto" in place of ${JSON.stringify(query.transports[0])}.`);
      return () => {};
    }
    let live = api.collection(query.table);
    for (const { field, op, value } of query.where) live = live.where(field, op, value);
    if (query.order !== undefined) live = live.orderBy(query.order.field, query.order.direction);
    if (query.limit !== undefined) live = live.limit(query.limit);
    return live.onSnapshot(
      (snapshot) =>
        onRows(
          snapshot.docs.map((doc) => {
            const data = doc.data();
            return { ...(isRecord(data) ? data : {}), id: doc.id };
          }),
        ),
      onError,
    );
  };
}
