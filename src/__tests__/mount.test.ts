/**
 * The tests of the mount contract and of the words of a component. The assertions of the types are constants: `pnpm
 * typecheck` fails when a type fits or does not fit against the constant.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import {
  checkCatalog,
  checkRecord,
  wordsOf,
  type ComponentRecord,
  type Mount,
  type MountInput,
  type MountMeter,
  type MountTracer,
  type Mounted,
  type TextFunction,
} from "../catalog.js";

// --- The types -------------------------------------------------------------------------------------------------------

/** A stand-in for the element of a page: the tests build with no DOM types. */
interface FakeElement {
  textContent: string | null;
}

interface FlowProps {
  readonly label?: string | undefined;
}
interface FlowData {
  readonly links: readonly { readonly source: string; readonly target: string; readonly amount: number }[];
}
interface FlowPicked {
  readonly source: string | null;
}

// The signature of `mountFlow` of `@mark1russell7/visuals` 0.7.0: its own logger, tracer and meter types, an optional
// `emit` with one event name, no `theme`, and an `update` whose props are optional.
interface FlowLogger {
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}
interface FlowSpan {
  setAttributes(attributes: Readonly<Record<string, string | number>>): unknown;
  setStatus(status: { readonly code: number; readonly message?: string }): unknown;
  recordException(exception: Error | string): unknown;
  end(): void;
}
interface FlowTelemetry {
  readonly tracer?: { startSpan(name: string, options?: { readonly attributes?: Readonly<Record<string, string | number>> }): FlowSpan } | undefined;
  readonly meter?: MountMeter | undefined;
}
interface FlowMountInput {
  readonly props?: FlowProps | null | undefined;
  readonly rows?: FlowData | null | undefined;
  readonly emit?: ((event: "pick", payload: FlowPicked) => void) | undefined;
  readonly logger?: FlowLogger | undefined;
  readonly telemetry?: FlowTelemetry | undefined;
}
interface FlowMount {
  update(rows: FlowData | null | undefined, props?: FlowProps | null): void;
  destroy(): void;
}
type MountFlow = (element: FakeElement, input: FlowMountInput) => FlowMount;

type Fits<T, Contract> = T extends Contract ? true : false;
type FlowContract = Mount<FlowProps, FlowData, FakeElement>;

const flowFits: Fits<MountFlow, FlowContract> = true;
// A mount with no `destroy`, and a mount with no `update`, do not fit. The first line is the control of the two.
const bothFit: Fits<(el: FakeElement, input: MountInput) => { update(): void; destroy(): void }, Mount<unknown, unknown, FakeElement>> = true;
const noDestroyFits: Fits<(el: FakeElement, input: MountInput) => { update(): void }, Mount<unknown, unknown, FakeElement>> = false;
const noUpdateFits: Fits<(el: FakeElement, input: MountInput) => { destroy(): void }, Mount<unknown, unknown, FakeElement>> = false;
// The host names the type of its element: a module that needs an element does not fit the default.
const noElementFits: Fits<MountFlow, Mount<FlowProps, FlowData>> = false;
// A host gives `emit` and `theme`.
const noThemeInput: Fits<{ emit: MountInput["emit"] }, MountInput> = false;
const noEmitInput: Fits<{ theme: "dark" }, MountInput> = false;

// The structural tracer of the contract fits the tracer of the charts, and the reverse.
const tracerFits: Fits<MountTracer, NonNullable<FlowTelemetry["tracer"]>> = true;

describe("the mount contract", () => {
  it("holds the assertions of the types", () => {
    expect([flowFits, bothFit, noDestroyFits, noUpdateFits, noElementFits, noThemeInput, noEmitInput, tracerFits]).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("gives a module the props, the rows, the events and the theme, and takes update and destroy", () => {
    const events: unknown[] = [];
    const mount: Mount<FlowProps, FlowData, FakeElement> = (el, { props, rows, emit, theme }) => {
      const show = (data: FlowData | null | undefined, label: string | undefined): void => {
        el.textContent = `${label ?? "Flow"}: ${data?.links.length ?? 0} (${theme})`;
      };
      show(rows, props?.label);
      emit("pick", { source: null });
      return {
        update: (data, next) => show(data, next?.label),
        destroy: () => {
          el.textContent = null;
        },
      };
    };
    const el: FakeElement = { textContent: null };
    const mounted: Mounted<FlowProps, FlowData> = mount(el, { props: { label: "Money" }, rows: { links: [] }, emit: (event, payload) => events.push([event, payload]), theme: "dark" });
    expect(el.textContent).toBe("Money: 0 (dark)");
    expect(events).toEqual([["pick", { source: null }]]);
    mounted.update({ links: [{ source: "a", target: "b", amount: 1 }] });
    expect(el.textContent).toBe("Flow: 1 (dark)");
    mounted.destroy();
    expect(el.textContent).toBeNull();
  });
});

// --- The field `text` and `wordsOf` ----------------------------------------------------------------------------------

const plain: ComponentRecord = {
  id: "list",
  version: "1.0.0",
  kind: "text",
  places: ["page"],
  title: "List",
  hint: "A list of titles.",
  icon: ["M1 1 H9"],
  layer: "text",
  order: 1,
  accepts: [{ shape: "sequence" }],
  props: { type: "object" },
  actions: [],
  module: { href: "/shared/components/list.js", export: "mount" },
  fits: [],
  preview: { props: {}, rows: { items: [{ title: "One" }] } },
  tests: { fit: [], misfit: [] },
};
const searched: ComponentRecord = { ...plain, text: { href: "/shared/components/list.js", export: "words" } };

const words: TextFunction<{ title?: string }, { items: readonly { title: string }[] }> = (props, rows) => [
  ...(props?.title === undefined ? [] : [props.title]),
  ...(rows?.items.map((item) => item.title) ?? []),
];

const pointers = (result: Awaited<ReturnType<typeof wordsOf>>): string[] => (result.tag === "err" ? result.error.map((p) => p.pointer) : []);
const load = (module: unknown) => (): Promise<unknown> => Promise.resolve(module);

describe("the field text of a record", () => {
  it("passes the check of a record, with it and without it", () => {
    expect(checkRecord(plain).tag).toBe("ok");
    expect(checkRecord(searched).tag).toBe("ok");
    expect(checkCatalog([searched]).tag).toBe("ok");
  });

  it("is a module address: the check names each bad field", () => {
    const check = (text: unknown): string[] => {
      const result = checkRecord({ ...plain, text });
      return result.tag === "err" ? result.error.map((p) => p.pointer) : [];
    };
    expect(check("words")).toEqual(["/text"]);
    expect(check(null)).toEqual(["/text"]);
    expect(check({ href: "https://example.com/x.js", export: "words" })).toEqual(["/text/href"]);
    expect(check({ href: "/shared/a/../x.js", export: "words" })).toEqual(["/text/href"]);
    expect(check({ href: "/shared/x.js", export: "no name" })).toEqual(["/text/export"]);
    expect(check({ href: "/shared/x.js", export: "words", extra: 1 })).toEqual(["/text/extra"]);
    expect(check({})).toEqual(["/text/href", "/text/export"]);
  });
});

describe("wordsOf", () => {
  it("loads the module of the field text, and gives the words of the props and the rows", async () => {
    const hrefs: string[] = [];
    const result = await wordsOf(
      searched,
      (href) => {
        hrefs.push(href);
        return Promise.resolve({ words });
      },
      { title: "Plan" },
      { items: [{ title: "Order" }, { title: "Ship" }] },
    );
    expect(result).toEqual({ tag: "ok", value: ["Plan", "Order", "Ship"] });
    expect(hrefs).toEqual(["/shared/components/list.js"]);
  });

  it("gives no words and loads nothing for a record with no field text", async () => {
    let loads = 0;
    const result = await wordsOf(plain, () => Promise.resolve(loads++), {});
    expect(result).toEqual({ tag: "ok", value: [] });
    expect(loads).toBe(0);
  });

  it("gives a problem for a load that fails", async () => {
    for (const thrown of [new Error("404"), Object.create(null) as unknown]) {
      const result = await wordsOf(searched, () => Promise.reject(thrown), {});
      expect(pointers(result)).toEqual(["/text/href"]);
    }
    const sync = await wordsOf(
      searched,
      () => {
        throw new Error("no loader");
      },
      {},
    );
    expect(sync.tag === "err" ? sync.error[0]?.words : "").toContain("no loader");
  });

  it("gives a problem for a module with no such function", async () => {
    for (const module of [undefined, null, 7, {}, { words: "a text" }, Object.create({ words }) as unknown]) {
      expect(pointers(await wordsOf(searched, load(module), {}))).toEqual(["/text/export"]);
    }
  });

  it("gives a problem for a function that throws", async () => {
    const result = await wordsOf(
      searched,
      load({
        words: () => {
          throw new Error("bad rows");
        },
      }),
      {},
    );
    expect(pointers(result)).toEqual(["/text/export"]);
    expect(result.tag === "err" ? result.error[0]?.words : "").toContain("bad rows");
  });

  it("gives a problem for a result that is not a list of texts", async () => {
    const holes = new Array<string>(2);
    holes[1] = "a";
    for (const value of ["a", undefined, [1], ["a", null], holes, Promise.resolve(["a"]), { length: 0 }]) {
      expect(pointers(await wordsOf(searched, load({ words: () => value }), {}))).toEqual(["/text/export"]);
    }
  });

  it("gives each list of texts of the function, as a copy", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.string()), async (list) => {
        const result = await wordsOf(searched, load({ words: () => list }), {});
        expect(result).toEqual({ tag: "ok", value: list });
        if (result.tag === "ok") expect(result.value).not.toBe(list);
      }),
      { seed: seedOf("splay mount: wordsOf list"), numRuns: 200 },
    );
  });

  it("does not reject for any module and any result", async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), fc.anything(), async (value, props) => {
        for (const module of [value, { words: value }, { words: () => value }]) {
          const result = await wordsOf(searched, load(module), props);
          expect(["ok", "err"]).toContain(result.tag);
        }
      }),
      { seed: seedOf("splay mount: wordsOf any"), numRuns: 200 },
    );
  });
});
