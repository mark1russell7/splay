// Tests of the config of a live part: the check, its JSON Schema and the values of the input.
import { seedOf } from "@mark1russell7/rigor-generators";
import { schemaChecker } from "@mark1russell7/optional/schema";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { resolveLiveInput } from "../live-config.js";
import { LIVE_PART_SCHEMA, checkLivePart, type LivePartConfig } from "../live.js";

const CONFIG: LivePartConfig = {
  source: "store",
  operation: "tasks.list",
  input: { team: { $state: "team" }, tags: ["a", { $state: "tag" }], page: { size: 20, after: null } },
  path: "/rows",
  loading: { text: "The tasks load." },
  failed: { text: "" },
  empty: { rows: { items: [] } },
};

const read = schemaChecker(LIVE_PART_SCHEMA);
if (read.tag === "err") throw new Error(JSON.stringify(read.error));
const bySchema = read.value;

describe("checkLivePart", () => {
  it("accepts a config, and it is the same after JSON", () => {
    const copy: unknown = JSON.parse(JSON.stringify(CONFIG));
    expect(copy).toEqual(CONFIG);
    expect(checkLivePart(copy)).toEqual({ tag: "ok", value: CONFIG });
    expect(bySchema(copy).tag).toBe("ok");
  });

  it("needs only a source and an operation", () => {
    expect(checkLivePart({ source: "s", operation: "o" }).tag).toBe("ok");
  });

  it.each([
    ["a list", [], ""],
    ["no source", { operation: "o" }, "source"],
    ["a source of spaces", { source: " ", operation: "o" }, "source"],
    ["no operation", { source: "s" }, "operation"],
    ["an operation that is a number", { source: "s", operation: 1 }, "operation"],
    ["a field that is not known", { source: "s", operation: "o", poll: 5 }, "poll"],
    ["a reference to an event", { source: "s", operation: "o", input: { id: { $event: "id" } } }, "input/id"],
    ["a reference with one more key", { source: "s", operation: "o", input: [{ $state: "a", or: 1 }] }, "input/0"],
    ["a reference with no name", { source: "s", operation: "o", input: { $state: "" } }, "input"],
    ["a path with no slash", { source: "s", operation: "o", path: "rows" }, "path"],
    ["a path with a bad escape", { source: "s", operation: "o", path: "/a~2" }, "path"],
    ["a stand-in that is a text", { source: "s", operation: "o", loading: "Wait" }, "loading"],
    ["a stand-in with no field", { source: "s", operation: "o", empty: {} }, "empty"],
    ["a stand-in with two fields", { source: "s", operation: "o", failed: { text: "a", rows: [] } }, "failed"],
    ["a stand-in with a field that is not known", { source: "s", operation: "o", failed: { html: "<b>" } }, "failed/html"],
    ["a stand-in with a text that is a number", { source: "s", operation: "o", empty: { text: 3 } }, "empty/text"],
  ])("refuses %s, with the path of the field", (_name, config, path) => {
    const checked = checkLivePart(config);
    expect(checked.tag === "err" ? checked.error.path.join("/") : "ok").toBe(path);
    expect(bySchema(config).tag).toBe("err");
  });

  it("refuses a value that JSON cannot hold", () => {
    const cycle: Record<string, unknown> = {};
    cycle["self"] = cycle;
    expect(checkLivePart({ source: "s", operation: "o", input: { of: () => 1 } })).toMatchObject({ error: { path: ["input", "of"], found: "function" } });
    expect(checkLivePart({ source: "s", operation: "o", input: cycle })).toMatchObject({ error: { path: ["input", "self"] } });
    expect(checkLivePart({ source: "s", operation: "o", empty: { rows: [new Map()] } })).toMatchObject({ error: { path: ["empty", "rows", 0] } });
  });

  it("agrees with its JSON Schema for each JSON value (property)", async () => {
    // Most fields are good, so a config with many fields is good often enough.
    const mostly = <A, B>(good: fc.Arbitrary<A>, bad: fc.Arbitrary<B>): fc.Arbitrary<A | B> => fc.oneof({ weight: 12, arbitrary: good }, { weight: 1, arbitrary: bad });
    const name = mostly(fc.constantFrom("a", "tasks"), fc.constantFrom("", " ", "\n", "\u00a0"));
    const input = fc.letrec((tie) => ({
      any: fc.oneof({ depthSize: "small" }, fc.constantFrom(null, 1, "x", true), tie("ref"), fc.array(tie("any"), { maxLength: 3 }), fc.dictionary(mostly(fc.constantFrom("a", "", "b$", "__proto__"), fc.constantFrom("$state", "$event")), tie("any"), { maxKeys: 3 })),
      ref: fc.record({ $state: name }),
    })).any;
    const standIn = mostly(
      fc.oneof(fc.record({ text: fc.string() }), fc.record({ rows: fc.jsonValue({ maxDepth: 1 }) })),
      fc.oneof(fc.record({ text: name, rows: fc.constant([]) }, { requiredKeys: [] }), fc.record({ text: fc.constant(1) }), fc.jsonValue({ maxDepth: 1 })),
    );
    const config = fc.record(
      {
        source: mostly(name, fc.constant(2)),
        operation: name,
        input,
        path: mostly(fc.constantFrom("", "/", "/a/0", "/a~1b", "/\n", "/a\n"), fc.oneof(fc.constantFrom("a", "/~", "/a~2"), fc.string())),
        loading: standIn,
        failed: standIn,
        empty: standIn,
      },
      { requiredKeys: ["source", "operation"] },
    );
    let good = 0;
    await fc.assert(
      fc.property(mostly(config, fc.oneof(fc.jsonValue(), config.map((one) => ({ ...one, more: 1 })))), (value) => {
        // A JSON text gives the same value with own keys only.
        const json: unknown = JSON.parse(JSON.stringify(value));
        const checked = checkLivePart(json);
        if (checked.tag === "ok") good += 1;
        expect(bySchema(json).tag).toBe(checked.tag);
      }),
      { seed: seedOf("live part schema"), numRuns: 1500 },
    );
    expect(good).toBeGreaterThan(300);
  });
});

describe("resolveLiveInput", () => {
  it("puts the values of the page into the input", () => {
    expect(resolveLiveInput(CONFIG.input, { team: "web", tag: null })).toEqual({ tag: "ok", value: { team: "web", tags: ["a", null], page: { size: 20, after: null } } });
    expect(resolveLiveInput({ $state: "all" }, { all: { a: 1 } })).toEqual({ tag: "ok", value: { a: 1 } });
    expect(resolveLiveInput(undefined, {})).toEqual({ tag: "ok", value: {} });
  });

  it("names the first value that the page does not have", () => {
    expect(resolveLiveInput(CONFIG.input, { team: "web" })).toEqual({ tag: "err", error: "tag" });
    expect(resolveLiveInput({ $state: "constructor" }, {})).toEqual({ tag: "err", error: "constructor" });
  });
});
