/** The fakes of the tests of the entry `/kit`: elements, a document with a focus, a pointer page and a telemetry. */
import { vi } from "vitest";
import type { MountAttributes, MountTelemetry } from "../catalog.js";

export interface FakeEvent {
  readonly type: string;
  readonly key?: string;
  readonly timeStamp: number;
  prevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}
type Listener = (event: FakeEvent) => void;

let focused: FakeEl | null = null;

/** A fake element with the members that the kit uses. */
export class FakeEl {
  kids: (FakeEl | string)[] = [];
  readonly attrs: Map<string, string> = new Map<string, string>();
  readonly listeners: Map<string, Listener[]> = new Map<string, Listener[]>();
  readonly classList: { readonly add: (name: string) => void } = { add: (name) => this.setAttribute("class", [this.getAttribute("class"), name].filter(Boolean).join(" ")) };
  hidden: boolean = false;
  disabled: boolean = false;
  tabIndex: number = 0;
  value: string = "";
  form: FakeEl | null = null;
  readonly style: Record<string, string> = {};
  readonly tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); if (name === "disabled") this.disabled = true; }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  hasAttribute(name: string): boolean { return this.attrs.has(name); }
  removeAttribute(name: string): void { this.attrs.delete(name); }
  append(...kids: (FakeEl | string)[]): void { this.kids.push(...kids); }
  replaceChildren(...kids: (FakeEl | string)[]): void { this.kids = kids; }
  contains(other: FakeEl): boolean { return other === this || this.kids.some((kid) => typeof kid !== "string" && kid.contains(other)); }
  closest(): FakeEl | null { return this.form; }
  focus(): void { focused = this; }
  addEventListener(type: string, fn: Listener): void { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  dispatchEvent(event: { readonly type: string }): void { this.fire(event.type); }
  fire(type: string, key?: string, timeStamp = 0): FakeEvent {
    const event: FakeEvent = { type, timeStamp, ...(key === undefined ? {} : { key }), prevented: false, preventDefault() { this.prevented = true; }, stopPropagation: () => undefined };
    for (const fn of this.listeners.get(type) ?? []) fn(event);
    return event;
  }
  get textContent(): string { return this.kids.map((kid) => (typeof kid === "string" ? kid : kid.textContent)).join(""); }
  set textContent(text: string) { this.kids = [text]; }
  /** The first element under this one with the tag and the class of a selector of the form `tag.class`. */
  querySelector(selector: string): FakeEl | null {
    const [tag, name] = selector.split(".");
    for (const kid of this.kids) {
      if (typeof kid === "string") continue;
      if (kid.tag === tag && (kid.getAttribute("class") ?? "").split(" ").includes(name ?? "")) return kid;
      const deep = kid.querySelector(selector);
      if (deep) return deep;
    }
    return null;
  }
}

export interface FakePage {
  readonly head: FakeEl;
  readonly document: object;
  /** This function gives the element with the focus. */
  readonly focused: () => FakeEl | null;
}

/** This function makes a new fake document, with no focus. */
export function fakePage(): FakePage {
  focused = null;
  const head = new FakeEl("head");
  const document = {
    head,
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    get activeElement(): FakeEl | null { return focused; },
  };
  return { head, document, focused: () => focused };
}

export interface FakeTelemetry {
  readonly telemetry: MountTelemetry;
  readonly spans: { readonly name: string; readonly attributes: MountAttributes | undefined; ended: boolean; more?: MountAttributes; status?: number }[];
  readonly points: { readonly name: string; readonly value: number; readonly attributes: MountAttributes | undefined }[];
}

/** This function makes a tracer and a meter that keep their records. */
export function fakeTelemetry(): FakeTelemetry {
  const spans: FakeTelemetry["spans"] = [];
  const points: FakeTelemetry["points"] = [];
  const telemetry: MountTelemetry = {
    tracer: {
      startSpan(name, options) {
        const span: FakeTelemetry["spans"][number] = { name, attributes: options?.attributes, ended: false };
        spans.push(span);
        return { setAttributes: (more) => void (span.more = more), setStatus: ({ code }) => void (span.status = code), recordException: vi.fn(), end: () => { span.ended = true; } };
      },
    },
    meter: {
      createCounter: (name) => ({ add: (value, attributes) => void points.push({ name, value, attributes }) }),
      createHistogram: (name) => ({ record: (value, attributes) => void points.push({ name, value, attributes }) }),
    },
  };
  return { telemetry, spans, points };
}
