/**
 * The small DOM helpers of a page: the element builders, the theme of a page and the mark of a component.
 *
 * This module is the entry `/dom`. It imports nothing, so a page with no bundler loads one file. Its top level uses no API of a browser, so
 * Node.js imports it. It is the one home of these helpers: a package with a viewer imports them from here and keeps no copy.
 *
 * The rules of the attributes, for each builder:
 * - A value of `null`, `undefined` or `false` is left out.
 * - `text` sets the text of the element, and `html` sets its HTML. The builder does not clean the HTML: give only HTML that you trust.
 * - `on` adds a listener for each event name: `{ on: { click: go } }`.
 * - A key `on<event>` with a function adds a listener for that event: `{ onclick: go }`. A key with a different value is an attribute.
 * - `style` with an object sets each property, also a custom property, for example `--rows`. A string is the attribute as it is.
 * - The value `true` gives an empty attribute, for example `hidden`. An `aria-` attribute gets the text `"true"`, because ARIA reads only that text.
 * - Each other value becomes text.
 */

/** A child of an element: an element, a text, a number, a list of children, or nothing. */
export type Kid = Node | string | number | null | undefined | false | readonly Kid[];

/** The attributes of an element. The rules are in the comment of this module. */
export type Attrs = Readonly<Record<string, unknown>> | null | undefined;

/** The namespace of the elements of SVG. */
export const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The tags that `el` makes as SVG. A tag of both HTML and SVG (`a`, `title`, `style`, `script`) is not here: use `h` or `s` for it.
 */
export const SVG_TAGS: ReadonlySet<string> = new Set([
  "svg", "g", "defs", "use", "symbol", "marker", "clipPath", "mask", "pattern", "linearGradient", "radialGradient", "stop",
  "line", "circle", "ellipse", "rect", "path", "polyline", "polygon", "text", "tspan", "textPath", "foreignObject",
]);

/**
 * The attributes that read an empty value as something other than `true`. The browser reads `draggable=""` as `auto`.
 * Each `aria-` attribute is also in this group: an empty value is not a state.
 */
const TRUE_AS_TEXT: ReadonlySet<string> = new Set(["draggable"]);

/** This function gives the text of an attribute value, or null when the attribute is left out. A boolean attribute that is `true` gets the empty text. */
export function attrText(name: string, value: unknown): string | null {
  if (value === null || value === undefined || value === false) return null;
  if (value === true) return name.startsWith("aria-") || TRUE_AS_TEXT.has(name) ? "true" : "";
  return String(value);
}

/**
 * This function sets the properties of a style. The browser drops an assignment of a custom property (`style["--rows"] = "3"`) with no error,
 * so a custom property goes through `setProperty`. A value of `null` or `undefined` is left out.
 */
function setStyle(style: CSSStyleDeclaration, values: Readonly<Record<string, unknown>>): void {
  for (const [name, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;
    if (name.startsWith("--")) style.setProperty(name, String(value));
    else (style as unknown as Record<string, unknown>)[name] = value;
  }
}

/** This function sets the attributes of an element by the rules of this module. */
export function setAttrs(node: Element, attrs: Attrs): void {
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "text") node.textContent = String(value);
    else if (key === "html") node.innerHTML = String(value);
    else if (typeof value === "function" && /^on[a-z]+$/.test(key)) node.addEventListener(key.slice(2), value as EventListener);
    else if (key === "on" && typeof value === "object") {
      for (const [type, listener] of Object.entries(value as Readonly<Record<string, unknown>>)) {
        if (typeof listener === "function") node.addEventListener(type, listener as EventListener);
      }
    } else if (key === "style" && typeof value === "object") setStyle((node as HTMLElement).style, value as Readonly<Record<string, unknown>>);
    else node.setAttribute(key, attrText(key, value) ?? "");
  }
}

/** This function adds the children to a node. It skips `null`, `undefined` and `false`, and flattens the lists. */
export function append(node: ParentNode, kids: readonly Kid[]): void {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) append(node, kid as readonly Kid[]);
    else node.append(typeof kid === "object" ? (kid as Node) : String(kid));
  }
}

/** This function makes an element of HTML. */
export function h(tag: string, attrs?: Attrs, ...kids: Kid[]): HTMLElement {
  const node = document.createElement(tag);
  setAttrs(node, attrs);
  append(node, kids);
  return node;
}

/** This function makes an element of SVG. */
export function s(tag: string, attrs?: Attrs, ...kids: Kid[]): SVGElement {
  const node = document.createElementNS(SVG_NS, tag) as SVGElement;
  setAttrs(node, attrs);
  append(node, kids);
  return node;
}

/** This function makes an element of SVG for a tag of `SVG_TAGS`, and else an element of HTML. */
export function el(tag: string, attrs?: Attrs, ...kids: Kid[]): Element {
  return SVG_TAGS.has(tag) ? s(tag, attrs, ...kids) : h(tag, attrs, ...kids);
}

/** An element as data: its tag, its attributes and its children. A text child is plain text. */
export interface DomTree {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly kids: readonly (DomTree | string)[];
}

/**
 * This function makes the elements of a tree. The parts of a picture are SVG, and the others are HTML. The children of a `foreignObject` are HTML again.
 * `tagOf` gives another tag for an element of HTML, for example for a heading of another level.
 */
export function treeNode(tree: DomTree | string, tagOf: (tag: string) => string = (tag) => tag, inPicture = false): Node {
  if (typeof tree === "string") return document.createTextNode(tree);
  const picture = inPicture || tree.tag === "svg";
  const kids = tree.kids.map((kid) => treeNode(kid, tagOf, picture && tree.tag !== "foreignObject"));
  return picture ? s(tree.tag, tree.attrs, ...kids) : h(tagOf(tree.tag), tree.attrs, ...kids);
}

/**
 * This function tells if a page is dark. The choice of the reader on the root of the document wins, then the setting of the system.
 * With no `page`, it reads the document of the code. Give the document of a frame to read the theme of the frame.
 */
export function isDarkPage(page: Document = document): boolean {
  const { theme } = page.documentElement.dataset;
  return theme === "dark" || (!theme && (page.defaultView ?? globalThis).matchMedia("(prefers-color-scheme: dark)").matches);
}

/**
 * This function calls `run` each time that the colors of a page change: with the setting of the system, or with `data-theme` of the root.
 * The answer ends the watch. The query of the system only tells about a change, and `isDarkPage` gives the theme.
 */
export function watchTheme(page: Document, run: () => void): () => void {
  const media = page.defaultView?.matchMedia("(prefers-color-scheme: light)");
  const watch = new MutationObserver(run);
  watch.observe(page.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  media?.addEventListener("change", run);
  return () => {
    watch.disconnect();
    media?.removeEventListener("change", run);
  };
}

/** The attribute of the root of a mounted component. Its value is the id of its record in a catalog, for example `kit.toggle`. */
export const COMPONENT_ATTRIBUTE = "data-component";

/**
 * This function marks the root of a mounted component with the id of its record, and gives the root back. A part that draws nothing (null) stays null.
 * A host reads the mark, for example to give the actions of the type of the component.
 * A part that another part makes gets the mark of the outer part.
 */
export function mounted<E extends Element | null>(id: string, root: E): E {
  root?.setAttribute(COMPONENT_ATTRIBUTE, id);
  return root;
}
