/** The fakes of the tests of the entries `/element` and `/react`: a component, its telemetry, a page and a React. */
import type { Mount, MountAttributes, MountTelemetry } from "../catalog.js";
import type { MountPage, PageElement } from "../element.js";
import type { ReactParts, ReactRef } from "../react.js";

export interface Props {
  readonly label?: string;
  /** The step that throws. */
  readonly fails?: "mount" | "update" | "destroy" | "contract" | undefined;
}
export type Rows = readonly number[];

/** An element that keeps the text of the component. */
export class FakeElement implements PageElement {
  text: string | null = null;
  isConnected: boolean = false;
  readonly attributes: Map<string, string> = new Map<string, string>();
  readonly events: FakeEvent[] = [];
  replaceChildren(): void {
    this.text = null;
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  dispatchEvent(event: FakeEvent): boolean {
    this.events.push(event);
    return true;
  }
}

export class FakeEvent {
  readonly type: string;
  readonly detail: unknown;
  constructor(type: string, init?: { readonly detail?: unknown }) {
    this.type = type;
    this.detail = init?.detail;
  }
}

/** A component that writes its facts as text, and that counts its lives. */
export function component(): { mount: Mount<Props, Rows, FakeElement>; calls: string[]; emits: ((event: string, payload?: unknown) => void)[]; live: () => number } {
  const calls: string[] = [];
  const emits: ((event: string, payload?: unknown) => void)[] = [];
  let live = 0;
  const mount: Mount<Props, Rows, FakeElement> = (el, { props, rows, emit, theme }) => {
    calls.push("mount");
    if (props?.fails === "mount") throw new RangeError("no mount");
    if (props?.fails === "contract") return {} as ReturnType<Mount<Props, Rows, FakeElement>>;
    emits.push(emit);
    let last = props;
    const show = (data: Rows | null | undefined, next: Props | null | undefined): void => {
      last = next;
      el.text = `${next?.label ?? "-"}:${data?.join() ?? "-"}:${theme}`;
    };
    show(rows, props);
    live += 1;
    return {
      update(data, next) {
        calls.push("update");
        if (next?.fails === "update") throw new RangeError("no update");
        show(data, next);
      },
      destroy() {
        calls.push("destroy");
        live -= 1;
        if (last?.fails === "destroy") throw new RangeError("no destroy");
      },
    };
  };
  return { mount, calls, emits, live: () => live };
}

/** A tracer, a meter and a logger that keep each record. */
export function records(): {
  telemetry: MountTelemetry;
  logger: { warn(message: string, attributes: Readonly<Record<string, string>>): void };
  spans: { name: string; attributes: Record<string, unknown>; code?: number; exceptions: number; ended: number }[];
  points: { name: string; unit: string | undefined; value: number; attributes: MountAttributes }[];
  warnings: { message: string; attributes: Readonly<Record<string, string>> }[];
} {
  const spans: ReturnType<typeof records>["spans"] = [];
  const points: ReturnType<typeof records>["points"] = [];
  const warnings: ReturnType<typeof records>["warnings"] = [];
  return {
    spans,
    points,
    warnings,
    logger: { warn: (message, attributes) => void warnings.push({ message, attributes }) },
    telemetry: {
      tracer: {
        startSpan(name, options) {
          const span: (typeof spans)[number] = { name, attributes: { ...options?.attributes }, exceptions: 0, ended: 0 };
          spans.push(span);
          return {
            setAttributes: (more) => Object.assign(span.attributes, more),
            setStatus: ({ code }) => (span.code = code),
            recordException: () => (span.exceptions += 1),
            end: () => void (span.ended += 1),
          };
        },
      },
      meter: {
        createCounter: () => ({ add: () => undefined }),
        createHistogram: (name, options) => ({ record: (value, attributes = {}) => void points.push({ name, unit: options?.unit, value, attributes }) }),
      },
    },
  };
}

/** The functions of the class of a custom element that the browser calls. */
export interface TagElement extends FakeElement {
  props: Props | null | undefined;
  rows: Rows | null | undefined;
  connectedCallback(): void;
  disconnectedCallback(): void;
  attributeChangedCallback(name: string, before: string | null, value: string | null): void;
}

/** A page with custom elements. `put`, `take` and `write` do the work of the browser. */
export function fakePage(): { page: MountPage<FakeElement, FakeEvent>; make(tag: string): TagElement; put(el: TagElement): void; take(el: TagElement): void; write(el: TagElement, name: string, value: string | null): void } {
  const tags = new Map<string, new () => FakeElement>();
  return {
    page: {
      HTMLElement: FakeElement,
      CustomEvent: FakeEvent,
      customElements: {
        define(tag, element) {
          if (tags.has(tag)) throw new Error(`the tag ${tag} exists`);
          tags.set(tag, element);
        },
      },
    },
    make(tag) {
      const Tag = tags.get(tag);
      if (Tag === undefined) throw new Error(`no tag ${tag}`);
      return new Tag() as TagElement;
    },
    put(el) {
      el.isConnected = true;
      el.connectedCallback();
    },
    take(el) {
      el.isConnected = false;
      el.disconnectedCallback();
    },
    write(el, name, value) {
      const before = el.getAttribute(name);
      if (value === null) el.attributes.delete(name);
      else el.attributes.set(name, value);
      const observed = (el.constructor as unknown as { observedAttributes: readonly string[] }).observedAttributes;
      if (observed.includes(name)) el.attributeChangedCallback(name, before, value);
    },
  };
}

/** The element that the fake React makes. */
export interface FakeNode {
  readonly type: string;
  readonly props: Record<string, unknown>;
}

/** A React with hooks for one component. `render` draws and runs the effects, and `unmount` runs each cleanup. */
export function fakeReact(): { react: ReactParts<FakeNode>; render(draw: () => FakeNode, el: FakeElement): FakeNode; unmount(): void; restart(): void } {
  const refs: ReactRef<unknown>[] = [];
  const effects: { run: () => void | (() => void); deps: readonly unknown[] | undefined; due: boolean; cleanup: void | (() => void) }[] = [];
  let ref = 0;
  let effect = 0;
  const clean = (): void => {
    for (const one of effects) {
      const { cleanup } = one;
      one.cleanup = undefined;
      cleanup?.();
    }
  };
  const flush = (): void => {
    for (const one of effects) {
      if (!one.due) continue;
      one.due = false;
      one.cleanup?.();
      one.cleanup = one.run();
    }
  };
  return {
    react: {
      createElement: (type, props) => ({ type, props }),
      useRef<T>(initial: T): ReactRef<T> {
        return (refs[ref++] ??= { current: initial }) as ReactRef<T>;
      },
      useLayoutEffect(run, deps) {
        const old = effects[effect];
        const due = old === undefined || deps === undefined || deps.some((dep, i) => dep !== old.deps?.[i]);
        effects[effect++] = { run, deps, due, cleanup: old?.cleanup };
      },
    },
    render(draw, el) {
      ref = 0;
      effect = 0;
      const node = draw();
      (node.props["ref"] as ReactRef<unknown>).current = el;
      flush();
      return node;
    },
    unmount: clean,
    // The strict mode of React runs each cleanup and each effect one more time after the first render.
    restart() {
      clean();
      for (const one of effects) one.due = true;
      flush();
    },
  };
}
