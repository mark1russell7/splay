import { err, ok } from "@mark1russell7/optional";
import { assertSpansEnded, captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ATTR_LIVE_EVENT,
  ATTR_LIVE_OPERATION,
  ATTR_LIVE_SOURCE,
  LIVE_EVENTS,
  LIVE_SPAN,
  LIVE_WAIT,
  isEmptyAnswer,
  joinLive,
  liveSources,
  stepLive,
  type LiveError,
  type LiveFollow,
  type LiveListener,
  type LivePartConfig,
  type LiveState,
} from "../live.js";

/** One subscription of the fake source. */
interface Sub {
  readonly team: string;
  readonly input: unknown;
  readonly listener: LiveListener;
  ends: number;
}

/** A source that keeps each subscription. An eager source answers before `subscribe` returns. */
function fakeSource(eager: (sub: Sub) => void = () => {}): { subs: Sub[]; open: () => Sub[]; subscribe: (source: string, operation: string, input: unknown, listener: LiveListener) => () => void } {
  const subs: Sub[] = [];
  return {
    subs,
    open: () => subs.filter((sub) => sub.ends === 0),
    subscribe(_source, _operation, input, listener) {
      const sub: Sub = { team: String((input as { readonly team?: unknown }).team), input, listener, ends: 0 };
      subs.push(sub);
      eager(sub);
      return () => {
        sub.ends += 1;
      };
    },
  };
}

const CONFIG: LivePartConfig = { source: "work", operation: "tasks.list", input: { team: { $state: "team" } } };
const ERROR: LiveError = { stage: "source", words: "cut", cause: "cut" };

/** This function follows the config and keeps each state. */
function watch(sources: ReturnType<typeof liveSources>, values: Record<string, unknown> = { team: "a" }, config: LivePartConfig = CONFIG): { part: LiveFollow; states: LiveState[] } {
  const states: LiveState[] = [];
  return { part: sources.follow(config, { values, onState: (state) => states.push(state) }), states };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("stepLive", () => {
  const live: LiveState = { status: "live", value: 1 };
  it.each<[string, LiveState, Parameters<typeof stepLive>[1], LiveState]>([
    ["a start gives loading", { status: "idle" }, { type: "open" }, { status: "loading" }],
    ["a second start does nothing", live, { type: "open" }, live],
    ["an answer gives live", { status: "loading" }, { type: "value", value: 1 }, live],
    ["an answer after an error gives live", { status: "stale", value: 0, error: ERROR }, { type: "value", value: 1 }, live],
    ["an error with no value gives failed", { status: "loading" }, { type: "error", error: ERROR }, { status: "failed", error: ERROR }],
    ["an error keeps the last value as stale", live, { type: "error", error: ERROR }, { status: "stale", value: 1, error: ERROR }],
    ["an answer after the end does nothing", { status: "idle" }, { type: "value", value: 1 }, { status: "idle" }],
    ["an error after the end does nothing", { status: "idle" }, { type: "error", error: ERROR }, { status: "idle" }],
    ["an end gives idle", live, { type: "end" }, { status: "idle" }],
  ])("%s", (_name, state, event, next) => {
    expect(stepLive(state, event)).toEqual(next);
  });
});

describe("joinLive", () => {
  const live: LiveState = { status: "live", value: 1 };
  it.each<[string, LiveState, LiveState, LiveState]>([
    ["the old value stays while the new input loads", live, { status: "loading" }, { status: "stale", value: 1 }],
    ["the old value stays when the new input fails", live, { status: "failed", error: ERROR }, { status: "stale", value: 1, error: ERROR }],
    ["the new value replaces the old one", live, { status: "live", value: 2 }, { status: "live", value: 2 }],
    ["with no old value, the new state shows", { status: "failed", error: ERROR }, { status: "loading" }, { status: "loading" }],
  ])("%s", (_name, shown, next, joined) => {
    expect(joinLive(shown, next)).toEqual(joined);
  });
});

describe("isEmptyAnswer", () => {
  it("tells an empty answer from a value", () => {
    expect([undefined, null, [], {}, { rows: [] }, { nodes: [], edges: [] }].map(isEmptyAnswer)).toEqual([true, true, true, true, true, true]);
    expect([0, "", false, [0], { rows: [1] }, { rows: [], total: 0 }, new Date(0)].map(isEmptyAnswer)).toEqual([false, false, false, false, false, false, false]);
  });
});

describe("liveSources", () => {
  it("shares one subscription between the parts with the same input, and ends it when the last part leaves", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    const one = watch(sources, { team: "a", other: 1 });
    const two = watch(sources, { team: "a", other: 2 });
    expect([source.subs.length, sources.open]).toEqual([1, 1]);
    source.subs[0]!.listener.value([1]);
    expect([one.part.state, two.part.state]).toEqual([
      { status: "live", value: [1] },
      { status: "live", value: [1] },
    ]);
    const late = watch(sources);
    expect(late.states).toEqual([{ status: "live", value: [1] }]);
    one.part.end();
    late.part.end();
    expect(source.open()).toHaveLength(1);
    two.part.end();
    two.part.end();
    expect([source.subs[0]!.ends, sources.open]).toEqual([1, 0]);
    expect(two.part.state).toEqual({ status: "idle" });
  });

  it("does not share between two sources, two operations or two inputs", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    watch(sources);
    watch(sources, { team: "b" });
    watch(sources, { team: "a" }, { ...CONFIG, operation: "tasks.count" });
    watch(sources, { team: "a" }, { ...CONFIG, source: "play" });
    expect(sources.open).toBe(4);
  });

  it("shares two inputs with another order of the keys", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    watch(sources, {}, { ...CONFIG, input: { a: 1, b: 2 } });
    watch(sources, {}, { ...CONFIG, input: { b: 2, a: 1 } });
    expect(source.subs.map((sub) => sub.input)).toEqual([{ a: 1, b: 2 }]);
  });

  it("gives a part the value at its path, and the full answer to a part with no path", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    const rows = watch(sources, { team: "a" }, { ...CONFIG, path: "/page/rows" });
    const all = watch(sources);
    source.subs[0]!.listener.value({ page: { rows: [7] } });
    source.subs[0]!.listener.value({ page: {} });
    expect(rows.states).toEqual([{ status: "loading" }, { status: "live", value: [7] }, { status: "live", value: undefined }]);
    expect(all.part.state).toEqual({ status: "live", value: { page: {} } });
  });

  it("keeps the old value and the old subscription until the first value of a new input", () => {
    const source = fakeSource();
    const { part, states } = watch(liveSources(source.subscribe));
    source.subs[0]!.listener.value(["a1"]);
    part.values({ team: "b" });
    expect(source.open().map((sub) => sub.team)).toEqual(["a", "b"]);
    source.subs[0]!.listener.value(["a2"]);
    source.subs[1]!.listener.value(["b1"]);
    expect(source.open().map((sub) => sub.team)).toEqual(["b"]);
    source.subs[0]!.listener.value(["a3"]);
    source.subs[0]!.listener.error("late");
    expect(states).toEqual([
      { status: "loading" },
      { status: "live", value: ["a1"] },
      { status: "stale", value: ["a1"] },
      { status: "stale", value: ["a2"] },
      { status: "live", value: ["b1"] },
    ]);
  });

  it("keeps the old value when the new input fails before its first value", () => {
    const source = fakeSource();
    const { part } = watch(liveSources(source.subscribe));
    source.subs[0]!.listener.value(["a1"]);
    part.values({ team: "b" });
    source.subs[1]!.listener.error("cut");
    expect(part.state).toEqual({ status: "stale", value: ["a1"], error: ERROR });
    expect(source.open()).toHaveLength(2);
  });

  it("goes back to the old input with no new subscription, and ends the input between", () => {
    const source = fakeSource();
    const { part } = watch(liveSources(source.subscribe));
    source.subs[0]!.listener.value(["a1"]);
    part.values({ team: "b" });
    part.values({ team: "a" });
    expect(source.subs.map((sub) => sub.ends)).toEqual([0, 1]);
    expect(part.state).toEqual({ status: "live", value: ["a1"] });
    source.subs[1]!.listener.value(["late"]);
    expect(part.state).toEqual({ status: "live", value: ["a1"] });
  });

  it("ends an old input with no value at once", () => {
    const source = fakeSource();
    const { part, states } = watch(liveSources(source.subscribe));
    part.values({ team: "b" });
    part.values({ team: "b", other: 1 });
    expect(source.subs.map((sub) => sub.ends)).toEqual([1, 0]);
    expect(states).toEqual([{ status: "loading" }]);
  });

  it("keeps the last good value as stale after an error, and an answer makes it live again", () => {
    const source = fakeSource();
    const { states } = watch(liveSources(source.subscribe));
    const { listener } = source.subs[0]!;
    listener.error("cut");
    listener.value([1]);
    listener.error(new Error("cut again"));
    listener.value([2]);
    expect(states).toEqual([
      { status: "loading" },
      { status: "failed", error: ERROR },
      { status: "live", value: [1] },
      { status: "stale", value: [1], error: { stage: "source", words: "cut again", cause: new Error("cut again") } },
      { status: "live", value: [2] },
    ]);
  });

  it("waits with no subscription while the page has no value for the input", () => {
    const source = fakeSource();
    const { part, states } = watch(liveSources(source.subscribe), {});
    expect(source.subs).toEqual([]);
    part.values({ team: "a" });
    source.subs[0]!.listener.value([1]);
    part.values({});
    expect(source.subs[0]!.ends).toBe(1);
    expect(states).toEqual([{ status: "idle", waits: "team" }, { status: "loading" }, { status: "live", value: [1] }, { status: "idle", waits: "team" }]);
  });

  it("refuses a bad config and an input that is not JSON, and opens nothing", () => {
    const source = fakeSource();
    const warnings: string[] = [];
    const sources = liveSources(source.subscribe, { logger: { warn: (words) => warnings.push(words) } });
    const bad = watch(sources, {}, { ...CONFIG, input: { team: { $state: 1 as never } } });
    bad.part.values({ team: "a" });
    expect(bad.part.state).toMatchObject({ status: "failed", error: { stage: "config", cause: { path: ["input", "team"] } } });
    const odd = watch(sources, { team: 1n });
    expect(odd.part.state).toMatchObject({ status: "failed", error: { stage: "config" } });
    expect([source.subs.length, sources.open, warnings.length]).toEqual([0, 0, 2]);
    odd.part.values({ team: "a" });
    expect(odd.part.state).toEqual({ status: "loading" });
  });

  it("reads each value with the function of the host, and a refused value keeps the last good one", () => {
    const source = fakeSource();
    const states: LiveState[] = [];
    liveSources(source.subscribe).follow(CONFIG, {
      values: { team: "a" },
      read: (value) => {
        if (value === "throws") throw new RangeError("no");
        return Array.isArray(value) && value.length > 0 ? ok(value.length) : err({ path: ["rows"], expected: "list", found: "text" });
      },
      onState: (state) => states.push(state),
    });
    const { listener } = source.subs[0]!;
    listener.value([1, 2]);
    listener.value("text");
    listener.value("throws");
    listener.value([]);
    expect(states.map((state) => [state.status, "value" in state ? state.value : undefined, "error" in state ? [state.error?.stage, state.error?.words] : undefined])).toEqual([
      ["loading", undefined, undefined],
      ["live", 2, undefined],
      ["stale", 2, ["read", "$.rows: expected list, found text"]],
      ["stale", 2, ["read", "no"]],
      ["live", undefined, undefined],
    ]);
  });

  it("gives an answer that comes before subscribe returns", () => {
    const source = fakeSource((sub) => sub.listener.value([sub.team]));
    const { part, states } = watch(liveSources(source.subscribe));
    part.values({ team: "b" });
    expect(states).toEqual([
      { status: "live", value: ["a"] },
      { status: "live", value: ["b"] },
    ]);
    expect(source.open().map((sub) => sub.team)).toEqual(["b"]);
  });

  it("gives no event after an end in the middle of a call", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    const seen: string[] = [];
    const parts: LiveFollow[] = [];
    for (const name of ["one", "two"]) {
      parts.push(
        sources.follow(CONFIG, {
          values: { team: "a" },
          onState: (state) => {
            seen.push(`${name} ${state.status}`);
            if (state.status === "live") for (const part of parts) part.end();
          },
        }),
      );
    }
    source.subs[0]!.listener.value([1]);
    source.subs[0]!.listener.value([2]);
    source.subs[0]!.listener.error("late");
    expect(seen).toEqual(["one loading", "two loading", "one live"]);
    expect([source.subs[0]!.ends, sources.open]).toEqual([1, 0]);
  });

  it("ends a subscription when its part leaves before subscribe returns", () => {
    let leave = (): void => {};
    const source = fakeSource((sub) => {
      if (sub.team === "b") leave();
    });
    const sources = liveSources(source.subscribe);
    const { part } = watch(sources);
    leave = () => part.end();
    part.values({ team: "b" });
    expect(source.subs.map((sub) => sub.ends)).toEqual([1, 1]);
    expect(sources.open).toBe(0);
  });

  it("leaves no subscription when the end function of the host ends the part", () => {
    let leave = (): void => {};
    const source = fakeSource();
    const sources = liveSources((name, operation, input, listener) => {
      const end = source.subscribe(name, operation, input, listener);
      return () => {
        end();
        leave();
      };
    });
    const { part } = watch(sources);
    leave = () => part.end();
    part.values({ team: "b" });
    expect(source.subs.map((sub) => sub.ends)).toEqual([1, 1]);
    expect(sources.open).toBe(0);
  });

  it("gives the last event when a part causes an answer in the middle of a call", () => {
    const source = fakeSource();
    const sources = liveSources(source.subscribe);
    let more = true;
    sources.follow(CONFIG, {
      values: { team: "a" },
      onState: (state) => {
        if (state.status !== "live" || !more) return;
        more = false;
        source.subs[0]!.listener.value("new");
      },
    });
    const { states } = watch(sources);
    source.subs[0]!.listener.value("old");
    expect(states).toEqual([{ status: "loading" }, { status: "live", value: "new" }]);
  });

  it("fails when subscribe throws or gives no end function, and the next part tries again", () => {
    let tries = 0;
    const source = fakeSource();
    const sources = liveSources((name, operation, input, listener) => {
      tries += 1;
      if (tries === 1) throw new Error("no server");
      if (tries === 2) return undefined as never;
      return source.subscribe(name, operation, input, listener);
    });
    const first = watch(sources);
    const second = watch(sources);
    expect(first.part.state).toMatchObject({ status: "failed", error: { stage: "source", words: "no server" } });
    expect(second.part.state).toMatchObject({ status: "failed", error: { words: "the subscribe function gave no function that ends the subscription" } });
    expect(sources.open).toBe(0);
    expect(watch(sources).part.state).toEqual({ status: "loading" });
    expect([tries, sources.open]).toEqual([3, 1]);
  });

  it("tries again with the same input after a subscribe that threw, but not from onState", () => {
    let connected = false;
    let tries = 0;
    const source = fakeSource();
    const sources = liveSources((name, operation, input, listener) => {
      tries += 1;
      if (!connected) throw new Error("no channel");
      return source.subscribe(name, operation, input, listener);
    });
    let part: LiveFollow | undefined;
    part = sources.follow(CONFIG, { values: { team: "a" }, onState: () => part?.values({ team: "a" }) });
    expect([tries, part.state.status]).toEqual([1, "failed"]);
    part.values({ team: "a" });
    expect([tries, part.state.status]).toEqual([2, "failed"]);
    connected = true;
    part.values({ team: "a" });
    source.subs[0]!.listener.value([1]);
    part.values({ team: "a" });
    expect([tries, part.state]).toEqual([3, { status: "live", value: [1] }]);
    part.end();
    expect([source.subs[0]!.ends, sources.open]).toEqual([1, 0]);
  });

  it("continues with the other parts when a part or an end function throws, and the page gets the error", () => {
    const rejected: unknown[] = [];
    const warnings: string[] = [];
    vi.spyOn(Promise, "reject").mockImplementation((error: unknown) => {
      rejected.push((error as Error).message);
      return Promise.resolve() as never;
    });
    const source = fakeSource();
    const sources = liveSources((...args) => {
      const end = source.subscribe(...args);
      return () => {
        end();
        throw new Error("no end");
      };
    }, { logger: { warn: (words) => warnings.push(words) } });
    const bad = sources.follow(CONFIG, {
      values: { team: "a" },
      onState: () => {
        throw new Error("no view");
      },
    });
    const good = watch(sources);
    source.subs[0]!.listener.value([1]);
    expect(good.part.state).toEqual({ status: "live", value: [1] });
    bad.end();
    good.part.end();
    const broken = sources.follow(null as never, {
      onState: () => {
        throw new Error("no page");
      },
    });
    expect([broken.state.status, rejected.pop(), warnings.splice(3).length]).toEqual(["failed", "no page", 2]);
    expect(rejected).toEqual(["no view", "no view", "no end"]);
    expect(warnings).toEqual(["The function onState of the live part tasks.list threw: no view", "The function onState of the live part tasks.list threw: no view", "The function end of the live part tasks.list threw: no end"]);
    expect(sources.open).toBe(0);
  });

  it("gives the source a copy of the input", () => {
    const source = fakeSource();
    const team = { id: "a" };
    watch(liveSources(source.subscribe), { team });
    team.id = "b";
    expect(source.subs[0]!.input).toEqual({ team: { id: "a" } });
  });
});

describe("the order rules (property)", () => {
  const TEAMS = ["a", "b", "c"] as const;
  type Command =
    | { readonly do: "join"; readonly team: string | undefined }
    | { readonly do: "values"; readonly part: number; readonly team: string | undefined }
    | { readonly do: "end"; readonly part: number }
    | { readonly do: "value"; readonly sub: number }
    | { readonly do: "error"; readonly sub: number };
  const team = fc.option(fc.constantFrom(...TEAMS), { nil: undefined, freq: 8 });
  const index = fc.nat(11);
  const command: fc.Arbitrary<Command> = fc.oneof(
    { weight: 2, arbitrary: fc.record({ do: fc.constant("join" as const), team }) },
    { weight: 4, arbitrary: fc.record({ do: fc.constant("values" as const), part: index, team }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant("end" as const), part: index }) },
    { weight: 5, arbitrary: fc.record({ do: fc.constant("value" as const), sub: index }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant("error" as const), sub: index }) },
  );

  interface Part {
    follow: LiveFollow | undefined;
    readonly states: LiveState[];
    team: string | undefined;
    /** The input whose value the part shows. */
    held: string | undefined;
    ended: boolean;
  }

  /** This function runs the commands. `inner` holds the commands that the parts start in the middle of a call. */
  function run(commands: readonly Command[], eager: readonly string[], inner: readonly Command[]): void {
    const facts = new Map<Sub, { value?: number; error?: string }>();
    const parts: Part[] = [];
    const queue = [...inner];
    // An error in `onState` goes to the page, so the checks in it write to a list.
    const faults: string[] = [];
    let count = 0;
    const answer = (sub: Sub): void => {
      count += 1;
      if (sub.ends === 0) {
        facts.set(sub, { value: count });
        for (const part of parts) if (!part.ended && part.team === sub.team) part.held = sub.team;
      }
      sub.listener.value(count);
    };
    const source = fakeSource((sub) => {
      facts.set(sub, {});
      if (eager.includes(sub.team)) answer(sub);
    });
    const sources = liveSources(source.subscribe);
    const valuesOf = (name: string | undefined): Record<string, unknown> => (name === undefined ? {} : { team: name });
    const pick = <T>(list: readonly T[], at: number): T | undefined => (list.length === 0 ? undefined : list[at % list.length]);
    const apply = (now: Command): void => {
      if (now.do === "join") {
        if (parts.length >= 4) return;
        const part: Part = { follow: undefined, states: [], team: now.team, held: undefined, ended: false };
        parts.push(part);
        part.follow = sources.follow(CONFIG, {
          values: valuesOf(now.team),
          onState(state) {
            // No event after the end, and no empty view after a value while the part has an input.
            if (part.ended) faults.push(`${state.status} after the end`);
            const last = part.states.at(-1);
            if (last !== undefined && "value" in last && (state.status === "loading" || state.status === "failed")) faults.push(`${state.status} after a value`);
            part.states.push(state);
            const more = queue.shift();
            if (more !== undefined) apply(more);
          },
        });
      } else if (now.do === "values" || now.do === "end") {
        const part = pick(parts, now.part);
        if (part?.follow === undefined || part.ended) return;
        if (now.do === "end") {
          part.ended = true;
          part.follow.end();
          return;
        }
        part.team = now.team;
        if (now.team === undefined) part.held = undefined;
        part.follow.values(valuesOf(now.team));
      } else {
        const sub = pick(source.subs, now.sub);
        if (sub === undefined) return;
        if (now.do === "value") return answer(sub);
        count += 1;
        if (sub.ends === 0) facts.set(sub, { ...facts.get(sub), error: `cut ${count}` });
        sub.listener.error(`cut ${count}`);
      }
    };
    const openOf = (name: string): Sub | undefined => source.open().find((sub) => sub.team === name);
    const settle = (): void => {
      const teams = source.open().map((sub) => sub.team);
      expect(new Set(teams).size).toBe(teams.length);
      expect(sources.open).toBe(teams.length);
      expect(faults).toEqual([]);
      const needed = new Set<string>();
      for (const part of parts) {
        const state = part.follow?.state;
        if (part.ended || part.team === undefined) {
          expect(state?.status).toBe("idle");
          continue;
        }
        needed.add(part.team);
        const sub = openOf(part.team);
        expect(sub).toBeDefined();
        const { value, error } = facts.get(sub!)!;
        const errorOf = error === undefined ? {} : { error: { stage: "source", words: error, cause: error } };
        if (value !== undefined) {
          part.held = part.team;
          expect(state).toEqual({ status: error === undefined ? "live" : "stale", value, ...errorOf });
        } else if (inner.length === 0 && part.held !== undefined) {
          // The old input stays open, and its value stays in the view.
          needed.add(part.held);
          expect(state).toEqual({ status: "stale", value: facts.get(openOf(part.held)!)!.value, ...errorOf });
        } else if (inner.length === 0) expect(state).toEqual({ status: error === undefined ? "loading" : "failed", ...errorOf });
        else expect(["loading", "failed", "stale"]).toContain(state?.status);
      }
      if (inner.length === 0) expect(new Set(teams)).toEqual(needed);
    };
    for (const now of commands) {
      apply(now);
      settle();
    }
    queue.length = 0;
    for (const part of parts) {
      part.ended = true;
      part.follow?.end();
    }
    expect(sources.open).toBe(0);
    expect(source.subs.every((sub) => sub.ends === 1)).toBe(true);
    // A late event of an ended subscription goes to no part: the check is in `onState`.
    for (const sub of source.subs) sub.listener.value("late");
    expect(faults).toEqual([]);
  }

  const eager = fc.subarray([...TEAMS]);

  it("holds for each order of subscribe, value, error and end", async () => {
    await fc.assert(
      fc.property(fc.array(command, { maxLength: 40 }), eager, (commands, first) => run(commands, first, [])),
      { seed: seedOf("live: each order"), numRuns: 1000 },
    );
  });

  it("holds when the parts start commands in the middle of a call", async () => {
    await fc.assert(
      fc.property(fc.array(command, { maxLength: 30 }), eager, fc.array(command, { minLength: 1, maxLength: 12 }), run),
      { seed: seedOf("live: commands in a call"), numRuns: 1000 },
    );
  });
});

describe("the telemetry of the sources", () => {
  it("records a span, a time and the events, and never the input", async () => {
    const captured = captureTelemetry();
    try {
      const source = fakeSource();
      const sources = liveSources(source.subscribe, { telemetry: { tracer: captured.tracerProvider.getTracer("test"), meter: captured.meterProvider.getMeter("test") } });
      const good = watch(sources, { team: "secret-team" });
      watch(sources, { team: "secret-team" });
      source.subs[0]!.listener.value([1]);
      source.subs[0]!.listener.error(new RangeError("cut"));
      good.part.values({ team: "b" });
      source.subs[1]!.listener.error(new RangeError("no"));
      const gone = watch(sources, { team: "c" });
      gone.part.end();
      const spans = await captured.spans();
      assertSpansEnded(captured);
      const base = { [ATTR_LIVE_SOURCE]: "work", [ATTR_LIVE_OPERATION]: "tasks.list" };
      expect(spans.map((span) => [span.name, span.attributes, span.status.code])).toEqual([
        [LIVE_SPAN, { ...base, [ATTR_LIVE_EVENT]: "value" }, 0],
        [LIVE_SPAN, { ...base, [ATTR_LIVE_EVENT]: "error", "error.type": "RangeError" }, 2],
        [LIVE_SPAN, { ...base, [ATTR_LIVE_EVENT]: "end" }, 0],
      ]);
      const { resourceMetrics } = await captured.metricReader.collect();
      const metrics = resourceMetrics.scopeMetrics.flatMap((scope) => scope.metrics);
      const events = metrics.find((metric) => metric.descriptor.name === LIVE_EVENTS)!;
      expect(Object.fromEntries(events.dataPoints.map((point) => [point.attributes[ATTR_LIVE_EVENT], point.value]))).toEqual({ open: 3, value: 1, error: 2, end: 1 });
      expect(metrics.find((metric) => metric.descriptor.name === LIVE_WAIT)!.dataPoints).toHaveLength(3);
      expect(JSON.stringify([spans.map((span) => [span.attributes, span.events]), metrics])).not.toContain("secret-team");
    } finally {
      await captured.shutdown();
    }
  });

  it("logs one warning for each error, with no input", () => {
    const source = fakeSource();
    const warnings: unknown[] = [];
    const sources = liveSources(source.subscribe, { logger: { warn: (...args) => warnings.push(args) } });
    watch(sources, { team: "secret-team" });
    watch(sources, { team: "secret-team" });
    source.subs[0]!.listener.error(new RangeError("cut"));
    expect(warnings).toEqual([["The live part tasks.list of the source work failed: cut", { [ATTR_LIVE_SOURCE]: "work", [ATTR_LIVE_OPERATION]: "tasks.list", "error.type": "RangeError" }]]);
  });
});
