import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ok, type Result } from "@mark1russell7/optional";
import { UNSAFE_KEYS } from "@mark1russell7/optional/read";
import { checkShape, checkShapeDefinition, shapeById, type FieldKind, type Shape, type ShapeField } from "../shapes.js";
import { bindLive, bindOnce, bindRows, checkBinding, proposeBindings, resolveArgs, type BindError, type Binding, type Bound, type SourceAdapter } from "../bind.js";
import { UNSAFE_NAMES_TEXT, unsafeNameOf } from "../names.js";

/**
 * The probe of a class of bug: a shape and a binding are data, and their names become the keys of records. A write of
 * the key `__proto__` changes the prototype of a record. Each entry that builds a record from a shape or a binding
 * gets each unsafe name here, and refuses it.
 */
const NAMES = ["__proto__", "constructor", "prototype"] as const;

type Path = readonly (string | number)[];

/** A record with one own field. An object literal with the key `__proto__` sets the prototype, so the tests do not use one. */
const own = (name: string, value: unknown, more: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => Object.fromEntries([...Object.entries(more), [name, value]]);

/** The own fields of `Object.prototype`. A test compares them before and after its calls. */
const prototypeFields = (): unknown[] => Reflect.ownKeys(Object.prototype).map((key) => [key, Object.getOwnPropertyDescriptor(Object.prototype, key)]);

/** This function tells if each record of a value has the prototype `Object.prototype`, and each list `Array.prototype`. */
const isPlain = (value: unknown): boolean => {
  if (Array.isArray(value)) return Object.getPrototypeOf(value) === Array.prototype && value.every(isPlain);
  if (typeof value !== "object" || value === null) return true;
  return Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).every((key) => isPlain((value as Record<PropertyKey, unknown>)[key]));
};

const field = (name: string, kind: FieldKind = "number", more: Partial<ShapeField> = {}): ShapeField => ({ name, kind, role: kind === "point" ? "position" : "measure", description: "A value.", ...more });
const probeShape = (parts: Shape["parts"]): Shape => ({ id: "probe", title: "Probe", description: "A shape of the probe.", parts });

/** A shape whose part has the name. */
const partShape = (name: string, optional = false): Shape => probeShape([{ name, description: "A part.", fields: [field("value")], ...(optional ? { optional } : {}) }, { name: "rows", description: "A part.", fields: [] }]);
/** A shape with a field of the name. */
const fieldShape = (name: string, kind: FieldKind = "number", more: Partial<ShapeField> = {}): Shape => probeShape([{ name: "rows", description: "A part.", fields: [field("value"), field(name, kind, more)] }]);

/** A binding of the shape of the probe, with the map of its part `rows`. */
const probeBinding = (fields: Record<string, string> = {}, map: Record<string, unknown> = {}): Binding => ({ source: { kind: "query", name: "costs" }, shape: "probe", map: { rows: { fields }, ...map } }) as Binding;

const ROWS = [{ cost: 1, team: "build" }];

/** One call of an entry with an unsafe name, and the path of the refusal. */
interface Probe {
  readonly entry: string;
  readonly call: (name: string) => Result<unknown, { readonly path: Path }>;
  readonly path: (name: string) => Path;
}

/** The calls of the entry `/shapes`. */
const SHAPE_PROBES: readonly Probe[] = [
  { entry: "checkShapeDefinition: a part name", call: (name) => checkShapeDefinition(partShape(name)), path: () => ["parts", 0, "name"] },
  { entry: "checkShapeDefinition: an optional part name", call: (name) => checkShapeDefinition(partShape(name, true)), path: () => ["parts", 0, "name"] },
  { entry: "checkShapeDefinition: a field name", call: (name) => checkShapeDefinition(fieldShape(name)), path: () => ["parts", 0, "fields", 1, "name"] },
  { entry: "checkShapeDefinition: an optional field name", call: (name) => checkShapeDefinition(fieldShape(name, "point", { optional: true })), path: () => ["parts", 0, "fields", 1, "name"] },
  { entry: "checkShape: a part name", call: (name) => checkShape(partShape(name), own(name, [{ value: 1 }], { rows: [] })), path: (name) => [name] },
  { entry: "checkShape: an optional part name, with no rows", call: (name) => checkShape(partShape(name, true), { rows: [] }), path: (name) => [name] },
  { entry: "checkShape: a field name", call: (name) => checkShape(fieldShape(name), { rows: [own(name, 2, { value: 1 })] }), path: (name) => ["rows", name] },
  { entry: "checkShape: a field name, with a record as its value", call: (name) => checkShape(fieldShape(name, "point"), { rows: [own(name, { lat: 1, lon: 2, polluted: true }, { value: 1 })] }), path: (name) => ["rows", name] },
  { entry: "checkShape: an optional field name, with no value", call: (name) => checkShape(fieldShape(name, "number", { optional: true }), { rows: [{ value: 1 }, own(name, null, { value: 2 })] }), path: (name) => ["rows", name] },
  { entry: "checkShape: a field name, with no rows", call: (name) => checkShape(fieldShape(name), { rows: [] }), path: (name) => ["rows", name] },
];

/** The bindings with an unsafe name: in a shape of the options, and in the map. */
const BINDING_PROBES: readonly { readonly entry: string; readonly binding: (name: string) => Binding; readonly shapes: (name: string) => readonly Shape[]; readonly path: (name: string) => Path }[] = [
  { entry: "a shape with the part name", binding: () => probeBinding(), shapes: (name) => [partShape(name)], path: () => ["shape"] },
  { entry: "a shape with the field name", binding: () => probeBinding({ value: "cost" }), shapes: (name) => [fieldShape(name, "number", { optional: true })], path: () => ["shape"] },
  { entry: "a map of a part with the name", binding: (name) => probeBinding({}, own(name, { fields: {} })), shapes: () => [partShape("more", true)], path: (name) => ["map", name] },
  { entry: "a field name of the map of a part with no fields", binding: (name) => probeBinding(own(name, "team") as Record<string, string>), shapes: () => [partShape("more", true)], path: (name) => ["map", "rows", "fields", name] },
  { entry: "a field name of the map of a part with fields", binding: (name) => probeBinding(own(name, "team", { value: "cost" }) as Record<string, string>), shapes: () => [fieldShape("label", "text", { optional: true })], path: (name) => ["map", "rows", "fields", name] },
];

describe("the unsafe names __proto__, constructor and prototype", () => {
  let before: unknown[] = [];
  beforeEach(() => {
    before = prototypeFields();
  });
  afterEach(() => {
    expect(prototypeFields()).toEqual(before);
    expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  describe.each(NAMES)("%s", (name) => {
    it.each(SHAPE_PROBES)("$entry: a refusal with the path of the name", ({ call, path }) => {
      const result = call(name);
      expect(result.tag === "err" ? result.error.path : result.value).toEqual(path(name));
    });

    it.each(BINDING_PROBES)("checkBinding and bindRows, $entry: a refusal in the binding", ({ binding, shapes, path }) => {
      const checked = checkBinding(binding(name), shapes(name));
      expect(checked.tag === "err" ? checked.error.path : checked.value).toEqual(path(name));
      const steps: unknown[] = [];
      const bound = bindRows(binding(name), ROWS, { shapes: shapes(name), runStep: (_step, rows) => (steps.push(rows), ok(rows)) });
      expect(bound.tag === "err" ? [bound.error.stage, bound.error.path] : bound.value).toEqual(["binding", path(name)]);
      expect(steps).toEqual([]);
    });

    it.each(BINDING_PROBES)("bindOnce and bindLive, $entry: a refusal before the read", async ({ binding, shapes, path }) => {
      const reads: unknown[] = [];
      const adapter: SourceAdapter = { read: (request) => (reads.push(request), ROWS), subscribe: (request) => (reads.push(request), () => {}) };
      const once = await bindOnce(binding(name), { query: adapter }, { shapes: shapes(name) });
      expect(once.tag === "err" ? [once.error.stage, once.error.path] : once.value).toEqual(["binding", path(name)]);
      const results: Result<Bound, BindError>[] = [];
      bindLive(binding(name), { query: adapter }, { shapes: shapes(name) }, (result) => results.push(result))();
      expect(results.map((result) => (result.tag === "err" ? [result.error.stage, result.error.path] : result.value))).toEqual([["binding", path(name)]]);
      expect(reads).toEqual([]);
    });

    it("proposeBindings: no proposal of a shape with the name", () => {
      const fields = [{ name: "cost", kind: "number", role: "measure" }] as const;
      expect(proposeBindings(fields, [probeShape(partShape(name).parts.slice(0, 1))])).toEqual([]);
      expect(proposeBindings(fields, [fieldShape(name, "number", { optional: true })])).toEqual([]);
      // An optional part is not in a proposal. Its name still makes the shape one that `checkBinding` refuses.
      expect(proposeBindings(fields, [probeShape([...fieldShape("label", "text", { optional: true }).parts, ...partShape(name, true).parts.slice(0, 1)])])).toEqual([]);
      expect(proposeBindings(fields, [fieldShape("label", "text", { optional: true })]).map((proposal) => proposal.map)).toEqual([{ rows: { fields: { value: "cost" } } }]);
    });

    it("the name of a source field, of the key `from` and of an argument is data: it stays an own field", async () => {
      // The source row and the output have the name as an own field, as a value of `JSON.parse` can.
      const output = own(name, [own(name, 3, { team: "build" })]);
      const binding: Binding = { source: { kind: "query", name: "costs", args: own(name, { deep: own(name, [1, { $state: "picked" }]) }) as NonNullable<Binding["source"]["args"]> }, shape: "categories", map: { items: { from: name, fields: { name: "team", value: name } } } };
      expect(checkBinding(binding).tag).toBe("ok");
      const bound = bindRows(binding, output);
      expect(bound.tag === "ok" ? bound.value.data : bound.error).toEqual({ items: [{ name: "build", value: 3 }] });
      expect(isPlain(bound)).toBe(true);
      // A proposal has the name of a source field only as a value.
      const proposal = proposeBindings([{ name, kind: "number" }, { name: "team", kind: "text" }], [shapeById("categories")!])[0]!;
      expect(proposal.map).toEqual({ items: { fields: { name: "team", value: name } } });
      expect(isPlain(proposal)).toBe(true);

      const args = resolveArgs(binding.source.args, { state: { picked: "b" } });
      expect(args.tag).toBe("ok");
      if (args.tag !== "ok") return;
      expect(Object.keys(args.value)).toEqual([name]);
      expect(JSON.stringify(Object.getOwnPropertyDescriptor(args.value, name)?.value)).toBe(JSON.stringify({ deep: own(name, [1, "b"]) }));
      expect(isPlain(args.value)).toBe(true);
      const requests: unknown[] = [];
      const once = await bindOnce(binding, { query: { read: (request) => (requests.push(request), output) } }, { state: { picked: "b" } });
      expect(once.tag).toBe("ok");
      expect(isPlain(requests)).toBe(true);
    });

    it("an extra field of a row with the name stays an own field of the row", () => {
      const result = checkShape(shapeById("categories")!, { items: [own(name, { polluted: true }, { name: "a", value: 1 })] });
      expect(result.tag).toBe("ok");
      if (result.tag !== "ok") return;
      const row = result.value["items"]![0]!;
      expect(Object.keys(row)).toEqual(["name", "value", name]);
      expect(Object.getOwnPropertyDescriptor(row, name)?.value).toEqual({ polluted: true });
      expect(isPlain(result.value)).toBe(true);
    });

    it("the helpers name the part, and then the field", () => {
      expect(unsafeNameOf(partShape(name))).toEqual([name]);
      expect(unsafeNameOf(fieldShape(name))).toEqual(["rows", name]);
    });
  });

  it("the helpers accept each other name, also a name of the prototype of a record", () => {
    for (const name of ["proto", "__proto", "Constructor", "prototypes", "toString", "valueOf", "hasOwnProperty"]) expect(unsafeNameOf(fieldShape(name)), name).toBeUndefined();
  });
});

it("the names of this probe and of the error texts are the unsafe keys of the optional home", () => {
  expect([...UNSAFE_KEYS].sort()).toEqual([...NAMES].sort());
  expect(UNSAFE_NAMES_TEXT.split(/, | and /).sort()).toEqual([...NAMES].sort());
});

describe("a name of the prototype of a record that is not unsafe", () => {
  // The check reads only the own fields of a row and of the data: a row does not have the field `isPrototypeOf`
  // because its prototype has a function of that name.
  const kin: Shape = {
    id: "kin",
    title: "Kin",
    description: "Nodes with a parent, and notes.",
    parts: [
      {
        name: "nodes",
        description: "A node.",
        fields: [
          { name: "id", kind: "key", role: "id", description: "The id." },
          { name: "isPrototypeOf", kind: "key", role: "ref", optional: true, refers: { part: "nodes", acyclic: true }, description: "The id of the parent." },
          { name: "toString", kind: "number", role: "measure", optional: true, description: "The low end." },
          { name: "hi", kind: "number", role: "measure", optional: true, atLeast: "toString", description: "The high end." },
        ],
      },
      { name: "hasOwnProperty", optional: true, description: "A note.", fields: [{ name: "id", kind: "key", role: "id", description: "The id." }] },
    ],
  };

  it("is the name of an absent optional field and of an absent optional part", () => {
    expect(checkShapeDefinition(kin).tag).toBe("ok");
    const result = checkShape(kin, { nodes: [{ id: 1, hi: 5 }, own("isPrototypeOf", 1, { id: 2 })] });
    expect(result.tag === "ok" ? Object.keys(result.value) : result.error).toEqual(["nodes"]);
    expect(result.tag === "ok" && result.value["nodes"]!.map((row) => Object.entries(row))).toEqual([[["id", 1], ["hi", 5]], [["id", 2], ["isPrototypeOf", 1]]]);
  });

  it("is checked as each other field when a row has it", () => {
    const cycle = checkShape(kin, { nodes: [own("isPrototypeOf", 2, { id: 1 }), own("isPrototypeOf", 1, { id: 2 })] });
    expect(cycle.tag === "err" ? cycle.error.path : "ok").toEqual(["nodes", 0, "isPrototypeOf"]);
    const low = checkShape(kin, { nodes: [own("toString", 6, { id: 1, hi: 5 })] });
    expect(low.tag === "err" ? low.error : "ok").toEqual({ path: ["nodes", 0, "hi"], expected: "value not smaller than toString", found: "number" });
    const notes = checkShape(kin, own("hasOwnProperty", [{ id: "a" }, { id: "a" }], { nodes: [] }));
    expect(notes.tag === "err" ? notes.error.path : "ok").toEqual(["hasOwnProperty", 1, "id"]);
  });
});
