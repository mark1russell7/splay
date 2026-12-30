// @vitest-environment happy-dom
// Tests of the DOM helpers of the entry `/dom`, on a real document tree of happy-dom.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as dom from "../dom.js";
import {
  append, attrText, COMPONENT_ATTRIBUTE, el, h, isDarkPage, mounted, s, setAttrs, SVG_NS, SVG_TAGS, treeNode, watchTheme, type DomTree,
} from "../dom.js";
import * as kit from "../kit.js";

const HTML_NS = "http://www.w3.org/1999/xhtml";
/** A text that is markup. A helper that reads it as HTML makes an image and a script. */
const MARKUP = '<img src="x" onerror="go()"><script>go()</script> & "more"';

/** The window of happy-dom, with its setting of the color scheme of the system. */
interface TestWindow {
  readonly happyDOM: { readonly settings: { readonly device: { prefersColorScheme: string } } };
}

/** This function sets the color scheme of the system. The window of happy-dom examines its media queries only at a `resize`. */
function systemTheme(theme: "light" | "dark"): void {
  (window as unknown as TestWindow).happyDOM.settings.device.prefersColorScheme = theme;
  window.dispatchEvent(new Event("resize"));
}

/** This function waits until the document gave its changes to each observer. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

afterEach(() => {
  systemTheme("light");
  delete document.documentElement.dataset["theme"];
});

describe("the entry", () => {
  it("imports nothing, so it has no framework and a page with no bundler loads one file", () => {
    const code = readFileSync("src/dom.ts", "utf8");
    expect(code.split("\n").filter((line) => /^\s*import\b|\bfrom\s+["']|\bimport\s*\(|\brequire\s*\(/.test(line))).toEqual([]);
  });

  it("gives the kit its builders: the two entries have one function for each name", () => {
    const shared = Object.keys(dom).filter((name) => name in kit);
    expect(shared.sort()).toEqual([
      "COMPONENT_ATTRIBUTE", "SVG_NS", "SVG_TAGS", "append", "attrText", "el", "h", "isDarkPage", "mounted", "s", "setAttrs", "watchTheme",
    ]);
    for (const name of shared) expect(Reflect.get(kit, name), name).toBe(Reflect.get(dom, name));
  });
});

describe("attrText", () => {
  it("leaves out null, undefined and false", () => {
    for (const value of [null, undefined, false]) expect(attrText("hidden", value)).toBeNull();
  });

  it("gives true as an empty attribute, or as the text true for ARIA and draggable", () => {
    expect(attrText("hidden", true)).toBe("");
    expect(attrText("aria-hidden", true)).toBe("true");
    expect(attrText("draggable", true)).toBe("true");
  });

  it("gives each other value as text", () => {
    expect([attrText("aria-selected", "false"), attrText("tabindex", 0), attrText("title", "")]).toEqual(["false", "0", ""]);
  });
});

describe("setAttrs", () => {
  it("sets the attributes, and leaves out null, undefined and false", () => {
    const node = document.createElement("details");
    setAttrs(node, { class: "x", hidden: true, open: false, title: null, lang: undefined, "aria-busy": true, "data-n": 3 });
    expect(Object.fromEntries([...node.attributes].map(({ name, value }) => [name, value]))).toEqual({ class: "x", hidden: "", "aria-busy": "true", "data-n": "3" });
  });

  it("changes nothing when the attributes are null or undefined", () => {
    const node = document.createElement("p");
    setAttrs(node, null);
    setAttrs(node, undefined);
    expect(node.outerHTML).toBe("<p></p>");
  });

  it("keeps markup in `text` and in an attribute as text", () => {
    const node = document.createElement("p");
    setAttrs(node, { text: MARKUP, title: MARKUP });
    expect([node.textContent, node.children.length, node.getAttribute("title")]).toEqual([MARKUP, 0, MARKUP]);
  });

  it("reads only `html` as HTML", () => {
    const node = document.createElement("p");
    setAttrs(node, { html: "<b>b</b>" });
    expect([node.children.length, node.firstElementChild?.tagName]).toEqual([1, "B"]);
  });

  it("adds a listener for each function in `on` and for each key on<event>, and a listener is no attribute", () => {
    const heard: string[] = [];
    const node = document.createElement("button");
    setAttrs(node, { on: { click: () => heard.push("on.click"), focus: "go()" }, onclick: () => heard.push("onclick"), ontoggle: () => heard.push("ontoggle") });
    for (const type of ["click", "focus", "toggle"]) node.dispatchEvent(new Event(type));
    expect(heard).toEqual(["on.click", "onclick", "ontoggle"]);
    expect(node.attributes.length).toBe(0);
  });

  it("keeps a key that starts with `on` as an attribute when its value is no function", () => {
    const node = document.createElement("p");
    setAttrs(node, { one: "crash", only: 3 });
    expect([node.getAttribute("one"), node.getAttribute("only")]).toEqual(["crash", "3"]);
  });
});

describe("the style of setAttrs", () => {
  it("sets each property of an object, also a custom property, and leaves out null and undefined", () => {
    const node = document.createElement("div");
    setAttrs(node, { style: { "--rows": 3, color: "red", width: null, height: undefined } });
    expect(node.style.getPropertyValue("--rows")).toBe("3");
    expect([node.style.color, node.style.width, node.style.height]).toEqual(["red", "", ""]);
  });

  it("gives a custom property to setProperty, because a browser drops its assignment with no error", () => {
    const set: [string, string][] = [];
    const style: Record<string, unknown> = { setProperty: (name: string, value: string) => void set.push([name, value]) };
    setAttrs({ style } as unknown as Element, { style: { "--rows": 3, color: "red" } });
    expect(set).toEqual([["--rows", "3"]]);
    expect([style["color"], "--rows" in style]).toEqual(["red", false]);
  });

  it("keeps a string as the attribute", () => {
    const node = document.createElement("span");
    setAttrs(node, { style: "left:3%" });
    expect(node.getAttribute("style")).toBe("left:3%");
  });
});

describe("append", () => {
  it("flattens the lists, skips null, undefined and false, and gives numbers and texts as text", () => {
    const list = document.createElement("ul");
    const kid = document.createElement("li");
    append(list, ["a", null, [1, [false, kid]], undefined, 0]);
    expect([...list.childNodes].map((node) => (node === kid ? "kid" : node.textContent))).toEqual(["a", "1", "kid", "0"]);
  });

  it("keeps markup in a child as text", () => {
    const node = document.createElement("p");
    append(node, [MARKUP, [MARKUP]]);
    expect([node.textContent, node.children.length]).toEqual([MARKUP + MARKUP, 0]);
  });
});

describe("the builders", () => {
  it("h makes HTML and s makes SVG, each with its attributes and its children", () => {
    const link = h("a", { href: "#x" }, "go");
    const part = s("a", { href: "#x" }, "go");
    expect([link.namespaceURI, link.getAttribute("href"), link.textContent]).toEqual([HTML_NS, "#x", "go"]);
    expect([part.namespaceURI, part.getAttribute("href"), part.textContent]).toEqual([SVG_NS, "#x", "go"]);
  });

  it("each builder keeps markup in a child as text", () => {
    for (const make of [h, s, el]) {
      const node = make("text", null, MARKUP);
      expect([node.textContent, node.children.length]).toEqual([MARKUP, 0]);
    }
  });

  it("el makes SVG for a tag of SVG_TAGS, and HTML for each other tag", () => {
    for (const tag of SVG_TAGS) expect(el(tag).namespaceURI, tag).toBe(SVG_NS);
    for (const tag of ["div", "a", "title", "style", "span"]) expect(el(tag).namespaceURI, tag).toBe(HTML_NS);
  });

  it("el gives the attributes and the children to the element", () => {
    expect((el("div", { class: "x" }, "a", el("b", null, "c"))).outerHTML).toBe('<div class="x">a<b>c</b></div>');
    expect(el("circle", { r: 2 }).getAttribute("r")).toBe("2");
  });

  it("SVG_TAGS has no tag of both HTML and SVG", () => {
    for (const tag of ["a", "title", "style", "script"]) expect(SVG_TAGS.has(tag)).toBe(false);
  });
});

describe("treeNode", () => {
  const tree = (tag: string, ...kids: (DomTree | string)[]): DomTree => ({ tag, attrs: {}, kids });
  const parts = (node: Element): (string | null)[][] => [...node.querySelectorAll("*")].map(({ localName, namespaceURI }) => [localName, namespaceURI]);

  it("makes the parts of a picture as SVG and the others as HTML, with their attributes", () => {
    const node = treeNode({ tag: "figure", attrs: { class: "f" }, kids: [tree("svg", tree("title", "T")), tree("a", "go")] }) as Element;
    expect([node.namespaceURI, node.getAttribute("class"), node.textContent]).toEqual([HTML_NS, "f", "Tgo"]);
    expect(parts(node)).toEqual([["svg", SVG_NS], ["title", SVG_NS], ["a", HTML_NS]]);
  });

  it("makes the children of a foreignObject as HTML, and a picture in them as SVG again", () => {
    const node = treeNode(tree("svg", tree("foreignObject", tree("p", tree("svg", tree("a")))), tree("a"))) as Element;
    expect(parts(node)).toEqual([["foreignObject", SVG_NS], ["p", HTML_NS], ["svg", SVG_NS], ["a", SVG_NS], ["a", SVG_NS]]);
  });

  it("gives another tag to an element of HTML only", () => {
    const node = treeNode(tree("h2", tree("svg", tree("h2"))), (tag) => (tag === "h2" ? "h4" : tag)) as Element;
    expect([node.localName, node.firstElementChild?.firstElementChild?.localName]).toEqual(["h4", "h2"]);
  });

  it("keeps markup in a text as text", () => {
    const node = treeNode(tree("p", MARKUP)) as Element;
    expect([node.textContent, node.children.length]).toEqual([MARKUP, 0]);
    expect(treeNode(MARKUP).nodeType).toBe(Node.TEXT_NODE);
  });
});

describe("isDarkPage", () => {
  it("follows the system when the root has no choice", () => {
    expect(isDarkPage()).toBe(false);
    systemTheme("dark");
    expect(isDarkPage()).toBe(true);
  });

  it("takes the choice on the root before the setting of the system", () => {
    document.documentElement.dataset["theme"] = "dark";
    expect(isDarkPage()).toBe(true);
    systemTheme("dark");
    document.documentElement.dataset["theme"] = "light";
    expect(isDarkPage()).toBe(false);
  });

  it("reads the document that it gets, and not the document of the code", () => {
    document.documentElement.dataset["theme"] = "light";
    const frame = (theme: string | undefined, matches: boolean): Document =>
      ({ documentElement: { dataset: { theme } }, defaultView: { matchMedia: () => ({ matches }) } }) as unknown as Document;
    expect([isDarkPage(frame("dark", false)), isDarkPage(frame(undefined, true)), isDarkPage(frame(undefined, false))]).toEqual([true, true, false]);
  });
});

describe("watchTheme", () => {
  it("runs at a theme of the root that changes after the start, and not at the start", async () => {
    const seen: boolean[] = [];
    const stop = watchTheme(document, () => seen.push(isDarkPage()));
    await settled();
    expect(seen).toEqual([]);
    document.documentElement.dataset["theme"] = "dark";
    await settled();
    expect(seen).toEqual([true]);
    delete document.documentElement.dataset["theme"];
    await settled();
    expect(seen).toEqual([true, false]);
    stop();
  });

  it("runs at a theme of the system that changes after the start", () => {
    systemTheme("dark");
    const seen: boolean[] = [];
    const stop = watchTheme(document, () => seen.push(isDarkPage()));
    systemTheme("light");
    systemTheme("dark");
    expect(seen).toEqual([false, true]);
    stop();
  });

  it("does not run at a change of another attribute of the root", async () => {
    const run = vi.fn();
    const stop = watchTheme(document, run);
    document.documentElement.setAttribute("lang", "en");
    await settled();
    expect(run).not.toHaveBeenCalled();
    stop();
  });

  it("does not run after its end", async () => {
    systemTheme("dark");
    const run = vi.fn();
    watchTheme(document, run)();
    document.documentElement.dataset["theme"] = "dark";
    systemTheme("light");
    await settled();
    expect(run).not.toHaveBeenCalled();
  });

  it("watches the root of a document with no window", async () => {
    const root = document.createElement("html");
    const run = vi.fn();
    const stop = watchTheme({ documentElement: root, defaultView: null } as unknown as Document, run);
    root.setAttribute("data-theme", "dark");
    await settled();
    expect(run).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("mounted", () => {
  it("puts the id on the root and gives the root back, and the mark of the outer part wins", () => {
    const root = h("div");
    expect(mounted("kit.toggle", root)).toBe(root);
    expect(root.getAttribute(COMPONENT_ATTRIBUTE)).toBe("kit.toggle");
    expect(mounted("kit.row", root).getAttribute(COMPONENT_ATTRIBUTE)).toBe("kit.row");
  });

  it("leaves a component that draws nothing", () => {
    expect(mounted("kit.toggle", null)).toBeNull();
  });
});
