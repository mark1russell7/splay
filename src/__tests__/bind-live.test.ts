import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bindErrorText, bindLive, bindOnce, checkBinding, type Binding, type BindOptions } from "../bind.js";
import {
  AUTO_TRANSPORTS,
  LIVE_KIND,
  LIVE_OPERATORS,
  LIVE_TRANSPORTS,
  checkLiveSource,
  liveAdapter,
  liveBinding,
  liveQueryOf,
  pageApiOpen,
  type LiveBindingConfig,
  type LiveCondition,
  type LiveOpen,
  type LivePageQuery,
  type LiveQuery,
} from "../bind-live.js";

const MAP = { rows: { fields: {} } };
const CONFIG: LiveBindingConfig = {
  table: "tasks",
  where: [{ field: "site", op: "==", value: { $state: "site" } }, { field: "status", op: "in", value: ["open", "late"] }],
  order: { field: "due", direction: "desc" },
  limit: 20,
  shape: "table",
  map: MAP,
};
const made = (config: LiveBindingConfig): Binding => {
  const binding = liveBinding(config);
  if (binding.tag === "err") throw new Error(JSON.stringify(binding.error));
  return binding.value;
};
const pathOf = (config: unknown): unknown => {
  const binding = liveBinding({ shape: "table", map: MAP, ...(config as Partial<LiveBindingConfig>) } as LiveBindingConfig);
  return binding.tag === "ok" ? "ok" : binding.error.path.join("/");
};

/** A host that keeps each open query, so a test gives its rows and its errors. */
class FakeHost {
  readonly opened: { query: LiveQuery; rows: (rows: readonly unknown[]) => void; error: (cause: unknown) => void; stops: number }[] = [];
  readonly open: LiveOpen = (query, rows, error) => {
    const session = { query, rows, error, stops: 0 };
    this.opened.push(session);
    return () => void (session.stops += 1);
  };
}

/** This function follows a binding, and gives the text of each result: the ids of the rows, or the error. */
const follow = (binding: Binding, open: LiveOpen, options: BindOptions = {}): { readonly seen: string[]; readonly stop: () => void } => {
  const seen: string[] = [];
  const stop = bindLive(binding, { [LIVE_KIND]: liveAdapter(open) }, options, (result) => {
    seen.push(result.tag === "ok" ? result.value.data["rows"]!.map((row) => String(row["id"])).join(",") : bindErrorText(result.error));
  });
  return { seen, stop };
};

describe("liveBinding", () => {
  it("makes a binding of the kind live, and it stays the same after JSON", () => {
    const binding = made(CONFIG);
    expect(binding.source).toEqual({ kind: "live", name: "tasks", args: { where: CONFIG.where, order: CONFIG.order, limit: 20 } });
    const copy: unknown = JSON.parse(JSON.stringify(binding));
    expect(checkBinding(copy).tag).toBe("ok");
    expect(checkLiveSource((copy as Binding).source).tag).toBe("ok");
  });

  it("needs only a table, a shape and a map", () => {
    expect(made({ table: "tasks", shape: "table", map: MAP }).source).toEqual({ kind: "live", name: "tasks", args: {} });
  });

  it.each([
    ["a table with no name", { table: " " }, "source/name"],
    ["conditions that are not a list", { table: "t", where: {} }, "source/args/where"],
    ["a condition that is not a record", { table: "t", where: ["a"] }, "source/args/where/0"],
    ["a condition with one more field", { table: "t", where: [{ field: "a", op: "==", value: 1, or: 2 }] }, "source/args/where/0/or"],
    ["a condition with no field", { table: "t", where: [{ op: "==", value: 1 }] }, "source/args/where/0/field"],
    ["an operator that is not known", { table: "t", where: [{ field: "a", op: "like", value: 1 }] }, "source/args/where/0/op"],
    ["a condition with no value", { table: "t", where: [{ field: "a", op: "==" }] }, "source/args/where/0/value"],
    ["the literal null", { table: "t", where: [{ field: "a", op: "==", value: null }] }, "source/args/where/0/value"],
    ["one value for a list operator", { table: "t", where: [{ field: "a", op: "in", value: "x" }] }, "source/args/where/0/value"],
    ["an order that is a text", { table: "t", order: "due" }, "source/args/order"],
    ["an order with no field", { table: "t", order: { direction: "asc" } }, "source/args/order/field"],
    ["a direction that is not known", { table: "t", order: { field: "a", direction: "up" } }, "source/args/order/direction"],
    ["a limit of 0", { table: "t", limit: 0 }, "source/args/limit"],
    ["a transport that is not known", { table: "t", transport: "pigeon" }, "source/args/transport"],
    ["an argument that is not known", { table: "t", having: 1 }, "source/args/having"],
    ["a shape that is not known", { table: "t", shape: "none" }, "shape"],
  ])("refuses %s, with the path in the binding", (_name, config, path) => {
    expect(pathOf(config)).toBe(path);
  });

  it("permits a reference as the value of a list operator", () => {
    expect(pathOf({ table: "t", where: [{ field: "a", op: "in", value: { $state: "picked" } }] })).toBe("ok");
  });

  it("refuses a source of another kind", () => {
    expect(checkLiveSource({ kind: "query", name: "t" })).toMatchObject({ tag: "err", error: { path: ["kind"] } });
  });
});

describe("liveQueryOf", () => {
  const request = (args: Record<string, unknown>) => liveQueryOf({ kind: "live", name: "t", args });

  it("gives the transports in the order of the tries", () => {
    expect(AUTO_TRANSPORTS).toEqual(["websocket", "http-stream", "poll"]);
    expect(request({})).toEqual({ tag: "ok", value: { table: "t", where: [], transports: ["websocket", "http-stream", "poll"] } });
    for (const transport of LIVE_TRANSPORTS) expect(request({ transport })).toMatchObject({ value: { transports: [transport] } });
  });

  it("gives the direction asc for an order with no direction", () => {
    expect(request({ order: { field: "due" } })).toMatchObject({ value: { order: { field: "due", direction: "asc" } } });
  });

  it("removes only the conditions with the value null, and keeps the order of the others", async () => {
    const value = fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.boolean());
    const condition = fc.record({ field: fc.constantFrom("a", "b", "c"), op: fc.constantFrom(...LIVE_OPERATORS.slice(0, 6)), value });
    await fc.assert(
      fc.property(fc.array(condition, { maxLength: 6 }), (where) => {
        expect(request({ where })).toMatchObject({ tag: "ok", value: { where: where.filter((one) => one.value !== null) } });
      }),
      { seed: seedOf("splay/bind-live"), numRuns: 100 },
    );
  });
});

describe("liveAdapter", () => {
  it("opens the query with the values of the page state, and gives each change until the stop", () => {
    const host = new FakeHost();
    const { seen, stop } = follow(made(CONFIG), host.open, { state: { site: "north" } });
    const session = host.opened[0]!;
    expect(session.query).toEqual({
      table: "tasks",
      where: [{ field: "site", op: "==", value: "north" }, { field: "status", op: "in", value: ["open", "late"] }],
      order: { field: "due", direction: "desc" },
      limit: 20,
      transports: AUTO_TRANSPORTS,
    });
    session.rows([{ id: "a" }, { id: "b" }]);
    session.rows([{ id: "b" }]);
    stop();
    session.rows([]);
    expect(seen).toEqual(["a,b", "b"]);
    expect(session.stops).toBe(1);
  });

  it("follows each row when the state has no value for a condition", () => {
    const host = new FakeHost();
    follow(made(CONFIG), host.open, { state: { site: null } });
    expect(host.opened[0]!.query.where).toEqual([{ field: "status", op: "in", value: ["open", "late"] }]);
  });

  it("goes on after an error of the host", () => {
    const host = new FakeHost();
    const { seen } = follow(made({ ...CONFIG, where: [] }), host.open);
    host.opened[0]!.error("the link is lost");
    host.opened[0]!.rows([{ id: "a" }]);
    expect(seen[0]).toContain("the link is lost");
    expect(seen[1]).toBe("a");
  });

  it("opens no query for a state value that does not fit the operator", () => {
    const host = new FakeHost();
    const { seen } = follow(made({ ...CONFIG, where: [{ field: "a", op: "in", value: { $state: "picked" } }] }), host.open, { state: { picked: "one" } });
    expect(host.opened).toEqual([]);
    expect(seen[0]).toContain("$.args.where[0].value: expected list of values for the operator in, found string");
  });

  it("reads the first rows one time, and then stops the query", async () => {
    const host = new FakeHost();
    const read = bindOnce(made({ ...CONFIG, where: [] }), { live: liveAdapter(host.open) });
    await Promise.resolve();
    host.opened[0]!.rows([{ id: "a" }]);
    host.opened[0]!.rows([{ id: "b" }]);
    expect(await read).toMatchObject({ tag: "ok", value: { data: { rows: [{ id: "a" }] } } });
    expect(host.opened[0]!.stops).toBe(1);
  });

  it("stops the query of a read whose rows come before the open ends", async () => {
    let stops = 0;
    const open: LiveOpen = (_query, onRows) => {
      onRows([{ id: "a" }]);
      return () => void (stops += 1);
    };
    expect((await bindOnce(made({ ...CONFIG, where: [] }), { live: liveAdapter(open) })).tag).toBe("ok");
    expect(stops).toBe(1);
  });

  it("gives the error of a read, and stops the query", async () => {
    const host = new FakeHost();
    const read = bindOnce(made({ ...CONFIG, where: [] }), { live: liveAdapter(host.open) });
    await Promise.resolve();
    host.opened[0]!.error("no access");
    expect(await read).toMatchObject({ tag: "err", error: { stage: "source", cause: "no access" } });
    expect(host.opened[0]!.stops).toBe(1);
  });
});

describe("pageApiOpen", () => {
  /** A page API that keeps the calls of its query, with one snapshot of two documents. */
  const fakeApi = (calls: unknown[][]) => {
    const query: LivePageQuery = {
      where: (...args) => (calls.push(["where", ...args]), query),
      orderBy: (...args) => (calls.push(["orderBy", ...args]), query),
      limit: (...args) => (calls.push(["limit", ...args]), query),
      onSnapshot: (next) => {
        calls.push(["onSnapshot"]);
        next({ docs: [{ id: "a", data: () => ({ name: "one", id: "old" }) }, { id: "b", data: () => undefined }] });
        return () => void calls.push(["stop"]);
      },
    };
    return { collection: (path: string) => (calls.push(["collection", path]), query) };
  };

  it("uses the conditions, the order and the limit of the source, and gives each document with its id", async () => {
    const calls: unknown[][] = [];
    const bound = await bindOnce(made(CONFIG), { live: liveAdapter(pageApiOpen(fakeApi(calls))) }, { state: { site: "north" } });
    expect(bound).toMatchObject({ tag: "ok", value: { data: { rows: [{ name: "one", id: "a" }, { id: "b" }] } } });
    expect(calls).toEqual([["collection", "tasks"], ["where", "site", "==", "north"], ["where", "status", "in", ["open", "late"]], ["orderBy", "due", "desc"], ["limit", 20], ["onSnapshot"], ["stop"]]);
  });

  it("adds no condition, order or limit that the source does not have", () => {
    const calls: unknown[][] = [];
    follow(made({ table: "tasks", shape: "table", map: MAP }), pageApiOpen(fakeApi(calls))).stop();
    expect(calls).toEqual([["collection", "tasks"], ["onSnapshot"], ["stop"]]);
  });

  it("refuses a source that names a transport, and opens nothing", () => {
    const calls: unknown[][] = [];
    const { seen } = follow(made({ ...CONFIG, where: [] as LiveCondition[], transport: "poll" }), pageApiOpen(fakeApi(calls)));
    expect(calls).toEqual([]);
    expect(seen[0]).toContain('Use the transport "auto" in place of "poll"');
  });
});
