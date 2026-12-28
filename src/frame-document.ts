/**
 * The document of a sandboxed frame, as text, and the script that operates in it. This module has no DOM, so a server makes the text too.
 *
 * - `frameDocument` makes a whole page from a piece of HTML. Its script gives the piece an API: the data of the page and requests to the page.
 * - `withProbe` adds a small script to a page that a server sends. The script tells the height and the fragment of that page.
 * - The two scripts talk with `postMessage`. A frame with no `allow-same-origin` has an opaque origin, so a message has the target `*`.
 *   The page finds the frame by the window that sent the message, not by an origin.
 */

import { framePolicy, type FrameRules } from "./frame-rules.js";

/** The types of the messages between a frame and its page. */
export const FRAME_MESSAGES = {
  /** From the frame: the height of its page in pixels. */
  height: "splay-frame-height",
  /** From the frame: the fragment of its address, with no `#`. */
  hash: "splay-frame-hash",
  /** From the frame: its script operates, so the page can send the data. */
  ready: "splay-frame-ready",
  /** From the frame: a request with a number. */
  ask: "splay-frame-ask",
  /** From the frame: an error that no code of the frame caught. */
  fault: "splay-frame-fault",
  /** From the page: the data. */
  data: "splay-frame-data",
  /** From the page: `light`, `dark`, or an empty text for the theme of the system. */
  theme: "splay-frame-theme",
  /** From the page: the answer to the request with the same number. */
  answer: "splay-frame-answer",
  /** From the page: measure again and tell the height. */
  measure: "splay-frame-measure",
} as const;

const M = FRAME_MESSAGES;

/** The name of the API in a frame, when the page gives none. */
export const FRAME_API = "page";

/** The most errors of its scripts that one frame tells its page. The loads that its policy refused have a limit of the same size. */
const FAULTS_MAX = 20;
/** The name of the fault for a load that the policy of a frame refused. */
export const FRAME_REFUSED = "SecurityPolicyViolation";

/** The steps of growth in a row that show a page that follows the height of its own frame. */
const FOLLOW_STEPS = 8;

/** The options of the text of a frame. */
export interface FrameDocumentOptions {
  /** The name of the API in the frame: `window.<api>` has `data()`, `onData(fn)` and `ask(name, payload)`. The default is `FRAME_API`. */
  readonly api?: string | undefined;
  /** The addresses of style sheets, for example the colors and the fonts of the page. */
  readonly styles?: readonly string[] | undefined;
  /**
   * The modules that the frame loads before its first data, by their names in `window`. A frame has an opaque origin.
   * So the server sends each module, and each module that it imports, with the header `access-control-allow-origin: *`.
   */
  readonly modules?: Readonly<Record<string, string>> | undefined;
  /** More CSS, after the base style. */
  readonly style?: string | undefined;
  /** More script for the head, after the API exists. */
  readonly script?: string | undefined;
  /** True: the frame is as high as its whole page, with its margins and its overflow, so the page has no scroll in the frame. */
  readonly full?: boolean | undefined;
  /**
   * The rules of the frame. The default is `FRAME_RULES`. With `content`, the head has a Content Security Policy, so the rules must also
   * allow the addresses of `styles` and `modules`. The frame tells its page each load that the policy refuses.
   */
  readonly rules?: FrameRules | undefined;
}

/**
 * The measure of a frame with the option `full`. It gives the height of the whole page: the margins of the body and the overflow count too.
 *
 * - A page that shows its overflow in full has no overflow at that height. So the measure keeps a height that came from an overflow.
 * - A page can be higher than its frame at each height, for example with a script that reads `innerHeight`. Such a page grows without end.
 *   After `FOLLOW_STEPS` steps in a row with the growth of the frame, the measure holds the height from before these steps.
 *   A page that does not get lower at the held height did not follow its frame, so the hold ends.
 * - A new width starts the measure again.
 * - The measure after a resize waits for the listeners of the page. A script of the page can set its height there.
 * - A measure between a new height of the frame and its resize event does not count a step. The page did not answer the height yet.
 * - The first height of the frame, and the first height of the page, do not count as steps. The script can start before the frame has a height.
 */
const FULL_MEASURE = `
  let wide = innerWidth, view = innerHeight, shown = innerHeight, seen = 0, over = false, steps = 0, from = 0, hold = 0;
  const measure = () => {
    if (innerWidth !== wide) { wide = innerWidth; over = false; steps = 0; hold = 0; }
    const root = document.documentElement, body = document.body, all = root.scrollHeight;
    let height = Math.ceil(Math.max(root.getBoundingClientRect().height, body ? body.getBoundingClientRect().height : 0));
    if (all > innerHeight && all > height) { over = true; height = all; }
    else if (over && height < innerHeight) height = innerHeight;
    if (innerHeight !== shown) return hold ? Math.min(hold, height) : height;
    const grew = innerHeight - view, added = height - seen;
    if (view > 0 && seen > 0 && grew > 0 && added > 0 && added >= grew - 1) {
      if (steps === 0) from = seen;
      steps += 1;
      if (steps >= ${FOLLOW_STEPS}) hold = from;
    } else if (grew > 0) steps = 0;
    else if (grew < 0 && added >= 0) { steps = 0; hold = 0; }
    view = innerHeight; seen = height;
    return hold ? Math.min(hold, height) : height;
  };
  addEventListener("resize", () => { shown = innerHeight; setTimeout(size); });`;

/** The measure of the content alone. The height of the body does not follow the frame. */
const CONTENT_MEASURE = `
  const measure = () => {
    const body = document.body;
    const own = body ? Math.ceil(body.getBoundingClientRect().height) : 0;
    return own || Math.ceil(document.documentElement.scrollHeight);
  };`;

/** The step that sets the theme that the page tells. */
const SET_THEME = 'if (m.theme === "light" || m.theme === "dark") document.documentElement.dataset.theme = m.theme; else delete document.documentElement.dataset.theme;';

const NAME = /^[A-Za-z_$][\w$]*$/;

/** This function gives a text as a literal of JavaScript that is safe in a `script` element. */
const literal = (text: string): string => JSON.stringify(text).replace(/</g, "\\u003c");
/** This function escapes a text for an attribute in double quotes. */
const attribute = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** This function refuses a name that is not a name of JavaScript, because the name goes into a script. */
function checkName(name: string): string {
  if (!NAME.test(name)) throw new RangeError(`The name ${JSON.stringify(name)} in a frame is not a name of JavaScript.`);
  return name;
}

/**
 * This function gives the script of a frame of `frameDocument`.
 *
 * A browser stops the rendering of a frame of another origin that is far from the screen. Then the ResizeObserver of that frame gives no result.
 * A picture that draws from its data stays as small as its empty page until the reader scrolls to it.
 * Scripts and messages still operate in such a frame, and a measure by a script is correct there.
 * So the script also measures after each change of the document, each message of the page, and each load of an image or a font.
 */
function frameScript({ api = FRAME_API, modules = {}, full = false }: FrameDocumentOptions): string {
  const loads = Object.entries(modules).map(
    ([name, href]) => `import(${literal(href)}).then((m) => { window.${checkName(name)} = m; }, (err) => reportError(new Error(${literal(`The module ${name} of the frame did not load.`)}, { cause: err })))`,
  );
  const ready = `post({ type: "${M.ready}" })`;
  return `(() => {
  const post = (m) => parent.postMessage(m, "*");
  const left = { script: ${FAULTS_MAX}, load: ${FAULTS_MAX} };
  const fault = (error, words, kind = "script") => {
    const text = String((error && error.message) || words || error);
    if (left[kind] === 0 || text.startsWith("ResizeObserver loop")) return;
    left[kind] -= 1;
    post({ type: "${M.fault}", name: String((error && error.name) || "Error").slice(0, 80), message: text.slice(0, 500) });
  };
  addEventListener("error", (e) => fault(e.error, e.message));
  addEventListener("unhandledrejection", (e) => fault(e.reason));
  addEventListener("securitypolicyviolation", (e) => fault({ name: "${FRAME_REFUSED}", message: "The rules of the frame refused a load: " + e.effectiveDirective + "." }, "", "load"));
  let told = -1;${full ? FULL_MEASURE : CONTENT_MEASURE}
  const size = (again) => {
    const height = measure();
    if (again !== true && height === told) return;
    told = height;
    post({ type: "${M.height}", height });
  };
  const always = () => size(true);
  const watch = new ResizeObserver(size);
  watch.observe(document.documentElement);
  new MutationObserver(size).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener("DOMContentLoaded", () => { watch.observe(document.body); always(); });
  addEventListener("load", always);
  document.addEventListener("load", size, true);
  if (document.fonts) document.fonts.addEventListener("loadingdone", size);
  let n = 0, have = false, last;
  const wait = new Map(), subs = [], waiting = [];
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data || {};
    if (m.type === "${M.data}") {
      have = true; last = m.data;
      for (const ok of waiting.splice(0)) ok(last);
      for (const fn of subs) { try { fn(last); } catch (err) { reportError(err); } }
      size();
    } else if (m.type === "${M.theme}") {
      ${SET_THEME}
    } else if (m.type === "${M.measure}") {
      always();
    } else if (m.type === "${M.answer}" && wait.has(m.n)) {
      const w = wait.get(m.n); wait.delete(m.n);
      m.ok ? w.ok(m.result) : w.no(new Error(m.error || "The page did not answer."));
    }
  });
  window.${checkName(api)} = Object.freeze({
    data: () => (have ? Promise.resolve(last) : new Promise((ok) => waiting.push(ok))),
    onData(fn) { subs.push(fn); if (have) fn(last); },
    ask(name, payload) {
      n += 1; const k = n;
      return new Promise((ok, no) => { wait.set(k, { ok, no }); post({ type: "${M.ask}", n: k, name: String(name), payload }); });
    },
  });
  ${loads.length === 0 ? `${ready};` : `Promise.all([${loads.join(", ")}]).then(() => ${ready});`}
})();`;
}

const BASE_STYLE = ":root{color-scheme:light dark}:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}body{margin:0}";

/** The start of a style element, or the start of a style attribute with its quote. */
const STYLE_START = /<style\b|\sstyle\s*=\s*(["'])/gi;
/** A length in `vh`. Its number has one form for each text, so a long run of digits costs one pass. */
const SCREEN_UNITS = /(^|[^\w.#-])(-?(?:\d+(?:\.\d+)?|\.\d+))[dsl]?vh\b/gi;

/**
 * This function changes each length in `vh` in the styles of a page into pixels of a screen of `screen` pixels.
 * In a frame that is as high as its page, `100vh` is the height of the page, not of the screen. A part with `100vh` then grows with its frame.
 * The words of the page stay as they are. The time is linear in the length of the page, because a page that is not trusted can have any text.
 */
export function screenUnits(html: string, screen: number): string {
  const pixels = (_all: string, before: string, n: string): string => `${before}${Number(((Number(n) * screen) / 100).toFixed(2))}px`;
  const starts = new RegExp(STYLE_START);
  const ends = /<\/style>/gi;
  let out = "";
  let done = 0;
  // A style element with no end tag has no later end tag for the next one, so the search for an end tag stops at the first miss.
  let closed = true;
  for (let start = starts.exec(html); start !== null; start = starts.exec(html)) {
    let end: number;
    if (start[1] !== undefined) end = html.indexOf(start[1], starts.lastIndex) + 1;
    else {
      const open: number = closed ? html.indexOf(">", starts.lastIndex) : -1;
      ends.lastIndex = open + 1;
      closed = open !== -1 && ends.test(html);
      end = closed ? ends.lastIndex : 0;
    }
    if (end === 0) continue;
    out += html.slice(done, start.index) + html.slice(start.index, end).replace(SCREEN_UNITS, pixels);
    done = end;
    starts.lastIndex = end;
  }
  return out + html.slice(done);
}

/**
 * This function gives the page of a frame: the head with the style sheets, the style and the script, and then the HTML.
 * A `script` or a `style` with its end tag in it is refused, because the end tag ends the head. A name that is not a name of JavaScript is refused too.
 */
export function frameDocument(html: string, options: FrameDocumentOptions = {}): string {
  const { script = "", style = "", styles = [], rules } = options;
  const policy = framePolicy(rules);
  if (/<\/script/i.test(script) || /<\/style/i.test(style)) throw new RangeError("A script or a style of a frame cannot have its end tag.");
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    // The policy holds only for the content after it, so it comes before each style and script.
    (policy === "" ? "" : `<meta http-equiv="Content-Security-Policy" content="${attribute(policy)}">`) +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">' +
    styles.map((href) => `<link rel="stylesheet" href="${attribute(href)}">`).join("") +
    `<style>${BASE_STYLE}${style}</style><script>${frameScript(options)}${script === "" ? "" : `\n${script}`}</script>` +
    `</head><body>${html}</body></html>`
  );
}

/** This function gives the script of `withProbe`. It tells the height and the fragment of its page, and it sets the theme that the page tells. */
export function probeScript(): string {
  return `(() => {
  const post = (m) => parent.postMessage(m, "*");
  let told = -1;${CONTENT_MEASURE}
  const size = () => {
    const height = measure();
    if (height === told) return;
    told = height;
    post({ type: "${M.height}", height });
  };
  const hash = () => post({ type: "${M.hash}", hash: location.hash.slice(1) });
  addEventListener("DOMContentLoaded", () => { size(); hash(); if (document.body) new ResizeObserver(size).observe(document.body); });
  addEventListener("load", size);
  addEventListener("hashchange", hash);
  new ResizeObserver(size).observe(document.documentElement);
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data || {};
    if (m.type === "${M.theme}") { ${SET_THEME} }
  });
})();`;
}

/** This function gives the place directly after the start tag of the head, or `undefined`. The search for the end of the tag occurs one time. */
function headStart(page: string): number | undefined {
  const head = /<head(?=[\s>])/i.exec(page);
  const end = head === null ? -1 : page.indexOf(">", head.index);
  return end === -1 ? undefined : end + 1;
}

/** The options of `withProbe`. */
export interface ProbeOptions {
  /** The style that a page with no doctype gets, for example `body{margin:0}`. */
  readonly reset?: string | undefined;
  /** More HTML directly after the probe, for example a script with the data of the page. */
  readonly more?: string | undefined;
}

/**
 * This function adds the probe to a page: first in its head, else after its doctype.
 *
 * A search for the end of the head or for the body is not safe. The text of a script can hold such a tag, and then the probe cuts the script.
 * A page with no doctype gets one. Without it, the body fills the frame. Then each new height makes a larger body, and the frame grows to its limit.
 */
export function withProbe(page: string, { reset = "", more = "" }: ProbeOptions = {}): string {
  const tag = `<script>${probeScript()}</script>${more}`;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(page);
  if (doctype === null) return `<!doctype html>${reset === "" ? "" : `<style>${reset}</style>`}${tag}${page}`;
  const at = headStart(page) ?? doctype[0].length;
  return `${page.slice(0, at)}${tag}${page.slice(at)}`;
}

/** A message of a frame, after its check. */
export type FrameMessage =
  | { readonly type: "height"; readonly height: number }
  | { readonly type: "hash"; readonly hash: string }
  | { readonly type: "ready" }
  | { readonly type: "ask"; readonly n: number; readonly name: string; readonly payload: unknown }
  | { readonly type: "fault"; readonly name: string; readonly message: string };

/** This function reads a message of a frame. The scripts of a frame are not trusted, so a message with a bad form gives `undefined`. */
export function readFrameMessage(data: unknown): FrameMessage | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const m = data as Readonly<Record<string, unknown>>;
  const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
  switch (m["type"]) {
    case M.height:
      return typeof m["height"] === "number" && Number.isFinite(m["height"]) && m["height"] >= 0 ? { type: "height", height: Math.ceil(m["height"]) } : undefined;
    case M.hash:
      return isText(m["hash"], 400) ? { type: "hash", hash: m["hash"].replace(/^#/, "") } : undefined;
    case M.ready:
      return { type: "ready" };
    case M.ask:
      return typeof m["n"] === "number" && isText(m["name"], 400) ? { type: "ask", n: m["n"], name: m["name"], payload: m["payload"] } : undefined;
    case M.fault:
      return isText(m["name"], 80) && isText(m["message"], 500) ? { type: "fault", name: m["name"], message: m["message"] } : undefined;
    default:
      return undefined;
  }
}
