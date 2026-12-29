import { readFileSync } from "node:fs";
import { err, ok } from "@mark1russell7/optional";
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Mount } from "../catalog.js";
import { LIVE_ATTRIBUTE, liveSources, mountLive, type LiveElement, type LiveListener, type LiveMountOptions, type LiveMounted, type LivePartConfig, type LiveState } from "../live.js";
import { liveExample, type Channel } from "./live-example.js";
import { records } from "./mount-fixtures.js";

interface Props {
  readonly label?: string;
  readonly fails?: boolean;
}
type Rows = readonly unknown[];

/** An element that keeps each view: the text of a stand-in, or the text of the component. */
class LiveFake implements LiveElement {
  text = "";
  readonly views: string[] = [];
  readonly attributes: Map<string, string> = new Map<string, string>();
  show(text: string): void {
    this.text = text;
    this.views.push(text);
  }
  replaceChildren(...texts: string[]): void {
    this.text = texts.join("");
    if (texts.length > 0) this.views.push(this.text);
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
}

const CONFIG: LivePartConfig = {
  source: "work",
  operation: "tasks.list",
  input: { team: { $state: "team" } },
  path: "/rows",
  loading: { text: "Loading" },
  failed: { text: "No connection" },
  empty: { text: "No tasks" },
};

/** This function makes a source that counts its listeners, and a component that counts its lives. */
function stage(inMount: () => void = () => {}): {
  readonly el: LiveFake;
  readonly listeners: Map<LiveListener, string>;
  readonly states: LiveState[];
  readonly emitted: unknown[];
  readonly calls: string[];
  readonly lives: () => number;
  readonly sources: ReturnType<typeof liveSources>;
  put(more?: Partial<LiveMountOptions<Props, Rows>>, config?: LivePartConfig, el?: LiveFake): LiveMounted<Props>;
  send(rows: unknown): void;
} {
  const listeners = new Map<LiveListener, string>();
  const sources = liveSources((_source, _operation, input, listener) => {
    listeners.set(listener, String((input as { readonly team: unknown }).team));
    return () => void listeners.delete(listener);
  });
  const el = new LiveFake();
  const states: LiveState[] = [];
  const emitted: unknown[] = [];
  const calls: string[] = [];
  let lives = 0;
  const mount: Mount<Props, Rows, LiveFake> = (host, { props, rows, theme, emit }) => {
    calls.push("mount");
    const show = (data: Rows | null | undefined, next: Props | null | undefined): void => {
      if (next?.fails === true) throw new RangeError("no view");
      host.show(`${next?.label ?? "-"}:${data?.join() ?? "-"}:${theme}`);
    };
    show(rows, props);
    lives += 1;
    emit("shown", rows);
    inMount();
    return {
      update(data, next) {
        calls.push("update");
        show(data, next);
      },
      destroy() {
        calls.push("destroy");
        lives -= 1;
      },
    };
  };
  return {
    el,
    listeners,
    states,
    emitted,
    calls,
    sources,
    lives: () => lives,
    put: (more = {}, config = CONFIG, host = el) =>
      mountLive<Props, Rows, LiveFake>(host, mount, config, { sources, name: "list", values: { team: "a" }, emit: (event, payload) => emitted.push([event, payload]), onState: (state) => states.push(state), ...more }),
    send(rows) {
      for (const listener of [...listeners.keys()]) listener.value({ rows });
    },
  };
}

describe("mountLive", () => {
  it("shows the stand-ins and gives the component each value", () => {
    const { el, put, send, calls, emitted, listeners } = stage();
    put({ props: { label: "tasks" }, theme: "dark" });
    expect([el.text, el.attributes.get(LIVE_ATTRIBUTE)]).toEqual(["Loading", "loading"]);
    for (const listener of listeners.keys()) listener.error("cut");
    expect([el.text, el.attributes.get(LIVE_ATTRIBUTE)]).toEqual(["No connection", "failed"]);
    send([1]);
    send([1, 2]);
    expect([el.text, el.attributes.get(LIVE_ATTRIBUTE)]).toEqual(["tasks:1,2:dark", "live"]);
    expect(calls).toEqual(["mount", "update"]);
    for (const listener of listeners.keys()) listener.error("cut");
    expect([el.text, el.attributes.get(LIVE_ATTRIBUTE)]).toEqual(["tasks:1,2:dark", "stale"]);
    send([]);
    expect(el.text).toBe("No tasks");
    send([3]);
    expect(el.views).toEqual(["Loading", "No connection", "tasks:1:dark", "tasks:1,2:dark", "No tasks", "tasks:3:dark"]);
    expect(calls).toEqual(["mount", "update", "destroy", "mount"]);
    expect(emitted).toEqual([
      ["shown", [1]],
      ["shown", [3]],
    ]);
  });

  it("gives the component the rows of a stand-in, and the empty value when the config has no stand-in for it", () => {
    const { el, put, send } = stage();
    const { empty: _empty, ...rest } = CONFIG;
    put({}, { ...rest, loading: { rows: ["…"] } });
    expect(el.text).toBe("-:…:light");
    send([]);
    expect(el.text).toBe("-::light");
  });

  it("shows nothing for a state with no stand-in", () => {
    const { el, put, listeners } = stage();
    put({}, { source: "work", operation: "tasks.list", input: { team: "a" } });
    for (const listener of listeners.keys()) listener.error("cut");
    expect([el.text, el.views]).toEqual(["", []]);
  });

  it("keeps the old rows while a new input has no answer", () => {
    const { el, put, send, listeners } = stage();
    const part = put();
    send([1]);
    part.update({ values: { team: "b" } });
    expect([el.text, el.attributes.get(LIVE_ATTRIBUTE)]).toEqual(["-:1:light", "stale"]);
    for (const [listener, team] of listeners) if (team === "b") listener.value({ rows: [2] });
    expect([el.text, part.state]).toEqual(["-:2:light", { status: "live", value: [2] }]);
    expect([...listeners.values()]).toEqual(["b"]);
    expect(el.views).toEqual(["Loading", "-:1:light", "-:2:light"]);
  });

  it("takes new props and a new theme, and a field that is absent keeps its value", () => {
    const { el, put, send, calls } = stage();
    const part = put({ props: { label: "a" } });
    send([1]);
    part.update({ props: { label: "b" } });
    part.update({ theme: "dark" });
    part.update({});
    expect(el.views).toEqual(["Loading", "a:1:light", "b:1:light", "b:1:dark"]);
    part.update({ props: null });
    expect(el.text).toBe("-:1:dark");
    // A new theme starts the component again.
    expect(calls).toEqual(["mount", "update", "destroy", "mount", "update"]);
  });

  it("gives a refused value to the state, and keeps the last rows", () => {
    const { el, put, send, states } = stage();
    put({ read: (value) => (Array.isArray(value) ? ok(value) : err("not a list")) });
    send([1]);
    send("text");
    expect(el.text).toBe("-:1:light");
    expect(states.at(-1)).toEqual({ status: "stale", value: [1], error: { stage: "read", words: "not a list", cause: "not a list" } });
  });

  it("gives a bad config to the state, and shows nothing", () => {
    const { el, put, states, listeners } = stage();
    const part = put({}, { ...CONFIG, path: "rows" });
    expect(states).toMatchObject([{ status: "failed", error: { stage: "config", cause: { path: ["path"] } } }]);
    expect([el.text, listeners.size]).toEqual(["", 0]);
    part.destroy();
    expect(el.attributes.size).toBe(0);
  });

  it("tells a failed step of the component, and the next value starts it again", () => {
    const { el, put, send } = stage();
    const failures: unknown[] = [];
    const { telemetry, logger, spans, warnings } = records();
    const part = put({ props: { fails: true }, onFailure: ({ phase }) => failures.push(phase), telemetry, logger });
    send([1]);
    expect([failures, el.text]).toEqual([["mount"], ""]);
    part.update({ props: {} });
    expect(el.text).toBe("-:1:light");
    expect(spans.map((span) => [span.name, span.ended])).toEqual([
      ["splay.component mount", 1],
      ["splay.component mount", 1],
    ]);
    expect(warnings).toHaveLength(1);
  });

  it("draws one time more when the component changes the page while it draws", () => {
    let part: LiveMounted<Props> | undefined;
    let first = true;
    const { el, put, send, lives } = stage(() => {
      if (first) part?.update({ props: { label: "new" } });
      first = false;
    });
    part = put();
    send([1]);
    expect([el.text, lives()]).toEqual(["new:1:light", 1]);
  });
});

describe("the leak test of mountLive", () => {
  it("leaves no listener, no component and no attribute after destroy", () => {
    const { el, put, send, listeners, lives, sources, states } = stage();
    const other = new LiveFake();
    const parts = [put(), put({ onState: undefined }, CONFIG, other)];
    send([1]);
    parts[0]!.update({ values: { team: "b" } });
    expect([listeners.size, lives()]).toEqual([2, 2]);
    const late = [...listeners.keys()];
    for (const part of parts) part.destroy();
    for (const part of parts) part.destroy();
    expect([listeners.size, sources.open, lives()]).toEqual([0, 0, 0]);
    expect([el.text, el.attributes.size, other.text, other.attributes.size]).toEqual(["", 0, "", 0]);
    const count = states.length;
    for (const listener of late) listener.value({ rows: [9] });
    parts[0]!.update({ values: { team: "c" }, props: { label: "late" } });
    expect([listeners.size, lives(), el.text, states.length, parts[0]!.state]).toEqual([0, 0, "", count, { status: "idle" }]);
  });

  it("leaves nothing when the component destroys its part while it starts", () => {
    let part: LiveMounted<Props> | undefined;
    const { el, put, send, listeners, lives } = stage(() => part?.destroy());
    part = put();
    send([1]);
    expect([listeners.size, lives(), el.text, el.attributes.size]).toEqual([0, 0, "", 0]);
  });

  it("leaves nothing after each order of values, answers and destroys (property)", async () => {
    const step = fc.record({ do: fc.constantFrom("values", "send", "error", "destroy", "put"), at: fc.nat(3), team: fc.constantFrom("a", "b", undefined) });
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        const { put, listeners, lives, sources } = stage();
        const elements = [0, 1, 2, 3].map(() => new LiveFake());
        const parts = elements.map((el) => put({}, CONFIG, el));
        for (const { do: what, at, team } of steps) {
          const listener = [...listeners.keys()][at];
          if (what === "values") parts[at]!.update({ values: team === undefined ? {} : { team } });
          else if (what === "send") listener?.value({ rows: [at] });
          else if (what === "error") listener?.error("cut");
          else {
            parts[at]!.destroy();
            if (what === "put") parts[at] = put({ values: { team } }, CONFIG, elements[at]!);
          }
          expect(listeners.size).toBe(sources.open);
        }
        for (const part of parts) part.destroy();
        expect([listeners.size, sources.open, lives()]).toEqual([0, 0, 0]);
        expect(elements.every((el) => el.text === "" && el.attributes.size === 0)).toBe(true);
      }),
      { seed: seedOf("live: no leak"), numRuns: 300 },
    );
  });
});

describe("the example of the README", () => {
  it("has the lines of the module that this test runs", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    const block = /#### Live parts\n[^]*?```typescript\n([^]*?)```/.exec(readme)?.[1];
    const code = readFileSync(new URL("./live-example.ts", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    const lines = /\/\/ <example>\n([^]*?) *\/\/ <\/example>/.exec(code)?.[1]?.replaceAll(/^ {2}/gm, "");
    const entry = 'import { liveSources, mountLive, type LivePartConfig } from "../live.js";\n';
    expect(code).toContain(entry);
    expect(block).toBe(`${entry.replace("../live.js", "@mark1russell7/splay/live")}\n${lines}`);
  });

  it("follows the tasks of the team, and leaves nothing", () => {
    const requests: unknown[] = [];
    let open = 0;
    const channel: Channel = {
      follow(request, next) {
        requests.push(request);
        open += 1;
        next({ page: { items: (request.input as { readonly team: string }).team === "core" ? [{ title: "Write" }, { title: "Test" }] : [] } });
        return () => void (open -= 1);
      },
    };
    const el = new LiveFake();
    const { sources, part } = liveExample(
      el,
      (host, { rows }) => {
        const show = (data: typeof rows): void => host.show(data?.items.map((item) => item.title).join() ?? "");
        show(rows);
        return { update: show, destroy: () => {} };
      },
      channel,
    );
    expect(requests).toEqual([
      { source: "work", operation: "tasks.list", input: { team: "core", done: false } },
      { source: "work", operation: "tasks.list", input: { team: "docs", done: false } },
    ]);
    expect(el.views).toEqual(["Write,Test", "No tasks"]);
    expect([open, sources.open, el.text, part.state]).toEqual([0, 0, "", { status: "idle" }]);
  });
});
