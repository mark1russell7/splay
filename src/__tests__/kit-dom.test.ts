// Tests of the element builder of the kit. The package has no DOM, so the tests give the builder a small fake document.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { append, attrText, COMPONENT_ATTRIBUTE, el, h, isDarkPage, mounted, s, setAttrs, SVG_NS, SVG_TAGS, watchTheme } from "../kit.js";

/** A fake element with the members that the builder uses. */
class FakeNode {
  readonly kids: unknown[] = [];
  readonly attrs = new Map<string, string>();
  readonly listeners = new Map<string, unknown[]>();
  readonly style: Record<string, string> = {};
  textContent = "";
  innerHTML = "";
  readonly tag: string;
  readonly ns: string | null;
  constructor(tag: string, ns: string | null = null) {
    this.tag = tag;
    this.ns = ns;
  }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  append(...kids: unknown[]): void { this.kids.push(...kids); }
  addEventListener(type: string, fn: unknown): void { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
}

const fake = (node: unknown): FakeNode => node as FakeNode;
let saved: unknown;
beforeAll(() => {
  saved = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeNode(tag),
    createElementNS: (ns: string, tag: string) => new FakeNode(tag, ns),
  };
});
afterAll(() => {
  (globalThis as { document?: unknown }).document = saved;
});

describe("the watch of the theme", () => {
  it("runs at a change of the system and of the root, and at no change after its end", () => {
    const media = new EventTarget();
    const roots: { run: () => void; on: boolean }[] = [];
    vi.stubGlobal("MutationObserver", class {
      readonly entry: { run: () => void; on: boolean };
      constructor(run: () => void) { this.entry = { run, on: false }; roots.push(this.entry); }
      observe(_root: unknown, options: { attributeFilter: string[] }): void { this.entry.on = options.attributeFilter.includes("data-theme"); }
      disconnect(): void { this.entry.on = false; }
    });
    const change = (): void => { for (const { run, on } of roots) if (on) run(); };
    let runs = 0;
    const stop = watchTheme({ documentElement: {}, defaultView: { matchMedia: () => media } } as unknown as Document, () => { runs++; });
    media.dispatchEvent(new Event("change"));
    change();
    expect(runs).toBe(2);
    stop();
    media.dispatchEvent(new Event("change"));
    change();
    expect(runs).toBe(2);
    vi.unstubAllGlobals();
  });
});

describe("the attribute rules", () => {
  it("leaves out null, undefined and false, and gives true as an empty attribute, or as the text true for ARIA", () => {
    expect(attrText("hidden", null)).toBeNull();
    expect(attrText("hidden", undefined)).toBeNull();
    expect(attrText("hidden", false)).toBeNull();
    expect(attrText("hidden", true)).toBe("");
    expect(attrText("aria-hidden", true)).toBe("true");
    expect(attrText("draggable", true)).toBe("true");
    expect(attrText("hidden", true)).toBe("");
    expect(attrText("aria-selected", "false")).toBe("false");
    expect(attrText("tabindex", 0)).toBe("0");
  });

  it("sets text, html, listeners, a style object and the other attributes", () => {
    const go = (): void => undefined;
    const node = fake(h("div", { text: "Hi", class: "x", hidden: true, open: false, "aria-busy": true, on: { click: go }, style: { color: "red" }, "data-n": 3 }));
    expect(node.textContent).toBe("Hi");
    expect(Object.fromEntries(node.attrs)).toEqual({ class: "x", hidden: "", "aria-busy": "true", "data-n": "3" });
    expect(node.listeners.get("click")).toEqual([go]);
    expect(node.style).toEqual({ color: "red" });
    expect(fake(h("p", { html: "<b>b</b>" })).innerHTML).toBe("<b>b</b>");
  });

  it("sets a custom property of a style through setProperty, because the browser drops its assignment with no error", () => {
    const set: [string, string][] = [];
    const style: Record<string, unknown> = { setProperty: (name: string, value: string) => void set.push([name, value]) };
    setAttrs({ style } as unknown as Element, { style: { "--rows": 3, color: "red", width: null } });
    expect(set).toEqual([["--rows", "3"]]);
    expect([style["color"], "--rows" in style, "width" in style]).toEqual(["red", false, false]);
  });

  it("keeps a style string as the attribute", () => {
    expect(fake(h("span", { style: "left:3%" })).attrs.get("style")).toBe("left:3%");
  });

  it("adds a listener for a key on<event> with a function, and keeps a key such as one with a text as an attribute", () => {
    const go = (): void => {};
    const node = fake(h("details", { ontoggle: go, onclick: go, one: "crash", only: 3 }));
    expect([...node.listeners.keys()]).toEqual(["toggle", "click"]);
    expect([node.attrs.get("one"), node.attrs.get("only"), node.attrs.has("ontoggle")]).toEqual(["crash", "3", false]);
  });

  it("skips a listener that is not a function", () => {
    const node = new FakeNode("b");
    setAttrs(node as unknown as Element, { on: { click: "go()" } });
    expect(node.listeners.size).toBe(0);
  });
});

describe("the children", () => {
  it("flattens the lists, skips null, undefined and false, and gives numbers and texts as text", () => {
    const kid = new FakeNode("i");
    const node = fake(h("p", null, "a", null, [1, [false, kid as unknown as Node]], undefined, 0));
    expect(node.kids).toEqual(["a", "1", kid, "0"]);
  });

  it("adds children to a node that the builder did not make", () => {
    const node = new FakeNode("ul");
    append(node as unknown as ParentNode, [["x"], "y"]);
    expect(node.kids).toEqual(["x", "y"]);
  });
});

describe("the three builders", () => {
  it("h makes HTML and s makes SVG", () => {
    expect(fake(h("text")).ns).toBeNull();
    expect(fake(s("a")).ns).toBe(SVG_NS);
  });

  it("el makes SVG for a tag of SVG_TAGS, and HTML for each other tag", () => {
    for (const tag of SVG_TAGS) expect(fake(el(tag)).ns).toBe(SVG_NS);
    for (const tag of ["div", "a", "title", "style", "span"]) expect(fake(el(tag)).ns).toBeNull();
  });

  it("SVG_TAGS has no tag of both HTML and SVG", () => {
    for (const tag of ["a", "title", "style", "script"]) expect(SVG_TAGS.has(tag)).toBe(false);
  });
});

describe("the theme of a page", () => {
  it("takes the choice on the root before the setting of the system", () => {
    const root: { dataset: Record<string, string> } = { dataset: {} };
    vi.stubGlobal("document", { documentElement: root });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(isDarkPage()).toBe(true);
    root.dataset["theme"] = "light";
    expect(isDarkPage()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("the mark of a component", () => {
  it("puts the id on the root, and leaves a component that draws nothing", () => {
    const root = new FakeNode("div");
    expect(mounted("kit.toggle", root as unknown as Element)).toBe(root);
    expect(root.attrs.get(COMPONENT_ATTRIBUTE)).toBe("kit.toggle");
    expect(mounted("kit.toggle", null)).toBeNull();
  });
});
