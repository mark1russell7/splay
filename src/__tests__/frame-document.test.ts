// Tests of the text of a sandboxed frame, and of its scripts with fakes of a browser.
import { runInNewContext } from "node:vm";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { frameDocument, FRAME_MESSAGES, probeScript, readFrameMessage, screenUnits, withProbe, type FrameDocumentOptions } from "../frame.js";

const M = FRAME_MESSAGES;
/** This function gives the text of the first script of a page. */
const scriptOf = (page: string): string => page.slice(page.indexOf("<script>") + "<script>".length, page.indexOf("</script>"));

type Posted = { readonly type: string; readonly height?: number; readonly hash?: string; readonly n?: number; readonly name?: string; readonly message?: string };
type Api = { data(): Promise<unknown>; onData(fn: (data: unknown) => void): void; ask(name: string, payload?: unknown): Promise<unknown> };

/** This function starts a script with fakes of a browser. The fake ResizeObserver does not call back, as in a frame that is far from the screen. */
function start(script: string, start = 160) {
  const posted: Posted[] = [];
  const on = new Map<string, ((event: unknown) => void)[]>();
  const late: (() => void)[] = [];
  const mutations: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const errors: unknown[] = [];
  const page = { box: (_view: number): number => 40, end: (_view: number): number => 0, dataset: {} as Record<string, string> };
  const parent = { postMessage: (message: Posted) => void posted.push(message) };
  const box = { getBoundingClientRect: () => ({ height: page.box(view.innerHeight) }) };
  const view = {
    innerWidth: 360,
    innerHeight: start,
    parent,
    window: {} as Record<string, Api>,
    location: { hash: "#start" },
    reportError: (error: unknown) => void errors.push(error),
    setTimeout: (run: () => void) => void timers.push(run),
    document: {
      body: box,
      documentElement: { ...box, dataset: page.dataset, get scrollHeight(): number { return Math.max(view.innerHeight, page.box(view.innerHeight), page.end(view.innerHeight)); } },
      addEventListener: (_type: string, run: () => void) => void late.push(run),
      fonts: { addEventListener: (_type: string, run: () => void) => void late.push(run) },
    },
    ResizeObserver: class { observe(): void { /* no callback */ } },
    MutationObserver: class {
      constructor(run: () => void) { mutations.push(run); }
      observe(): void { /* the test calls it */ }
    },
    addEventListener: (type: string, run: (event: unknown) => void) => void on.set(type, [...(on.get(type) ?? []), run]),
  };
  runInNewContext(script, view);
  const fire = (type: string, event: unknown = {}): void => { for (const run of on.get(type) ?? []) run(event); };
  const heights = (): number[] => posted.filter(({ type }) => type === M.height).map(({ height }) => height ?? -1);
  return {
    posted, page, view, fire, heights, errors,
    api: (name = "page"): Api => view.window[name] as Api,
    message: (data: unknown, source: unknown = parent) => fire("message", { source, data }),
    mutate: () => { for (const run of mutations) run(); },
    late: () => { for (const run of late) run(); },
    resize: () => { fire("resize"); for (const run of timers.splice(0)) run(); },
    /** This function gives the frame each height that the script tells, until there is no new one. */
    settle(before: (step: number) => void = () => undefined): void {
      for (let step = 0; step < 200; step += 1) {
        const next = heights().at(-1) ?? 0;
        if (next === view.innerHeight) return;
        view.innerHeight = next;
        before(step);
        this.resize();
      }
      throw new Error(`The frame did not settle: ${view.innerHeight} px.`);
    },
  };
}

const frame = (options: FrameDocumentOptions = {}, height?: number) => start(scriptOf(frameDocument("<p>x</p>", options)), height);

describe("the text of a frame", () => {
  it("has the style sheets, the style, the API and the HTML", () => {
    const page = frameDocument("<p>Shipped</p>", { styles: ['/a.css?x="1"&y'], style: "body{padding:0}", script: "window.extra = 1;" });
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain('<link rel="stylesheet" href="/a.css?x=&quot;1&quot;&amp;y">');
    expect(page).toContain("body{padding:0}</style>");
    expect(page.indexOf("window.extra = 1;")).toBeGreaterThan(page.indexOf("window.page = Object.freeze("));
    expect(page.endsWith("</head><body><p>Shipped</p></body></html>")).toBe(true);
  });

  it("refuses an end tag in the script or the style, and a name that is no name", () => {
    expect(() => frameDocument("", { script: "</script><p>" })).toThrow(RangeError);
    expect(() => frameDocument("", { style: "</STYLE>" })).toThrow(RangeError);
    expect(() => frameDocument("", { api: "a;b" })).toThrow(RangeError);
    expect(() => frameDocument("", { modules: { "a-b": "/x.js" } })).toThrow(RangeError);
  });

  it("puts the address of a module into the script as a literal that cannot end the script", () => {
    const page = frameDocument("", { modules: { parts: '/x.js"</script>' } });
    expect(page.split("</script>")).toHaveLength(2);
    expect(page).toContain(String.raw`import("/x.js\"\u003c/script>")`);
  });

  it("changes the screen units in the styles only", () => {
    expect(screenUnits('<style>.a{height:50vh;top:-10dvh}</style><p style="height:100vh">100vh</p>', 800)).toBe('<style>.a{height:400px;top:-80px}</style><p style="height:800px">100vh</p>');
    expect(screenUnits("<STYLE media='x'>a{top:.5VH;left:1.5svh}b1vh.2vh{}</STYLE><i STYLE = 'top:1vh'>", 1000)).toBe("<STYLE media='x'>a{top:5px;left:15px}b1vh.2vh{}</STYLE><i STYLE = 'top:10px'>");
  });

  it("changes the same places as one expression over the page", async () => {
    // The expressions are easy to read, and they are slow on a hostile page. So they are the model of the test only.
    const places = /<style\b[^>]*>[\s\S]*?<\/style>|\sstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi;
    const units = /(^|[^\w.#-])(-?\d*\.?\d+)[dsl]?vh\b/gi;
    const model = (html: string): string => html.replace(places, (part) => part.replace(units, (_all, before: string, n: string) => `${before}${Number((Number(n) * 9).toFixed(2))}px`));
    const words = fc.constantFrom("<style", "<styles", "</style>", "</STYLE>", ">", " style", "style", " ", "=", '"', "'", "1", "50", ".", "-", "#", ":", "vh", "dvh", "a", "\u0130");
    await fc.assert(
      fc.property(fc.array(words, { maxLength: 40 }), (parts) => {
        const html = parts.join("");
        expect(screenUnits(html, 900)).toBe(model(html));
      }),
      { seed: 1225, numRuns: 5000 },
    );
  });

  it.each([
    ["digits", `<style>${"9".repeat(200_000)}</style>`],
    ["starts of a style element", "<style ".repeat(60_000)],
    ["style elements with no end", "<style>".repeat(150_000)],
    ["starts of a style attribute", " style=".repeat(60_000)],
  ])("reads a hostile page with many %s in linear time", (_name, html) => {
    const from = performance.now();
    expect(screenUnits(html, 800)).toBe(html);
    // The linear scan takes some milliseconds. An expression that starts again at each place takes many seconds.
    expect(performance.now() - from).toBeLessThan(2000);
  });
});

describe("the script of a frame", () => {
  it("tells its height one time, and again only when the page asks", () => {
    const one = frame();
    expect(one.posted).toEqual([{ type: M.ready }]);
    one.fire("DOMContentLoaded");
    one.mutate();
    expect(one.heights()).toEqual([40]);
    one.message({ type: M.measure });
    expect(one.heights()).toEqual([40, 40]);
  });

  it("measures after the data, a change of the document, a late image and a late font, with no callback of the observer", () => {
    const one = frame();
    one.fire("DOMContentLoaded");
    one.api().onData(() => { one.page.box = () => 300; });
    one.message({ type: M.data, data: {} });
    one.page.box = () => 320;
    one.mutate();
    one.page.box = () => 340;
    one.late();
    expect(one.heights()).toEqual([40, 300, 320, 340]);
  });

  it("gives the data to each reader: one that waits, one that comes late, and one after a reader that throws", async () => {
    const one = frame({ api: "shop" });
    const early = one.api("shop").data();
    const seen: unknown[] = [];
    one.api("shop").onData(() => { throw new Error("a bad reader"); });
    one.api("shop").onData((data) => seen.push(data));
    one.message({ type: M.data, data: 1 });
    one.message({ type: M.data, data: 2 });
    one.api("shop").onData((data) => seen.push(data));
    expect([await early, await one.api("shop").data(), seen, one.errors.length]).toEqual([1, 2, [1, 2, 2], 2]);
  });

  it("matches each answer with its request, and ignores a message of a different window", async () => {
    const one = frame();
    const first = one.api().ask("add", { n: 1 });
    const second = one.api().ask("drop");
    expect(one.posted.slice(1)).toEqual([{ type: M.ask, n: 1, name: "add", payload: { n: 1 } }, { type: M.ask, n: 2, name: "drop", payload: undefined }]);
    one.message({ type: M.answer, n: 1, ok: true, result: "forged" }, {});
    one.message({ type: M.answer, n: 2, ok: false, error: "No." });
    one.message({ type: M.answer, n: 1, ok: true, result: "done" });
    await expect(first).resolves.toBe("done");
    await expect(second).rejects.toThrow("No.");
  });

  it("takes the theme of the page, and gives the theme of the system back", () => {
    for (const one of [frame(), start(probeScript())]) {
      one.message({ type: M.theme, theme: "dark" });
      expect(one.page.dataset["theme"]).toBe("dark");
      one.message({ type: M.theme, theme: "" });
      expect(one.page.dataset["theme"]).toBe(undefined);
    }
  });

  it("tells its page the errors that no code caught, to a limit, and leaves out the notice of the observer", () => {
    const one = frame();
    one.fire("error", { message: "ResizeObserver loop completed with undelivered notifications." });
    one.fire("error", { error: new TypeError("x is not a function") });
    one.fire("unhandledrejection", { reason: "late" });
    expect(one.posted.slice(1)).toEqual([{ type: M.fault, name: "TypeError", message: "x is not a function" }, { type: M.fault, name: "Error", message: "late" }]);
    one.fire("securitypolicyviolation", { effectiveDirective: "img-src", blockedURI: "https://example.com/?secret" });
    expect(one.posted.at(-1)).toEqual({ type: M.fault, name: "SecurityPolicyViolation", message: "The rules of the frame refused a load: img-src." });
    for (let i = 0; i < 100; i += 1) one.fire("error", { message: "again" });
    expect(one.posted.filter(({ type }) => type === M.fault)).toHaveLength(21);
  });

  it("tells an error of a script also after many loads that the policy refused", () => {
    const one = frame();
    for (let i = 0; i < 100; i += 1) one.fire("securitypolicyviolation", { effectiveDirective: "img-src" });
    expect(one.posted.filter(({ type }) => type === M.fault)).toHaveLength(20);
    one.fire("error", { error: new TypeError("x is not a function") });
    expect(one.posted.at(-1)).toEqual({ type: M.fault, name: "TypeError", message: "x is not a function" });
  });
});

describe("the script of a frame with the option full", () => {
  const full = (height?: number) => {
    const one = frame({ full: true }, height);
    return { one, begin: () => { one.fire("DOMContentLoaded"); one.settle(); } };
  };

  it("follows a long page, a page that gets shorter, and an overflow below the body", () => {
    const { one, begin } = full();
    one.page.box = () => 6000;
    begin();
    expect(one.view.innerHeight).toBe(6000);
    one.page.box = () => 900;
    one.fire("load");
    one.settle();
    expect(one.view.innerHeight).toBe(900);
    one.page.end = () => 1500;
    one.fire("load");
    one.settle();
    expect(one.view.innerHeight).toBe(1500);
  });

  it("holds the height of a page that grows with its frame, also with a measure before each resize and with no height at the start", () => {
    for (const extra of [32, 5000]) {
      const { one, begin } = full();
      one.page.box = (view) => view + extra;
      begin();
      expect([one.view.innerHeight, one.heights().length <= 12]).toEqual([160 + extra, true]);

      const early = full();
      early.one.page.box = (view) => view + extra;
      early.one.fire("DOMContentLoaded");
      early.one.settle(() => early.one.fire("load"));
      expect(early.one.view.innerHeight).toBe(160 + extra);

      const empty = full(0);
      empty.one.page.box = (view) => (view === 0 ? 0 : view + extra);
      empty.one.fire("DOMContentLoaded");
      empty.one.view.innerHeight = 160;
      empty.one.resize();
      empty.one.settle();
      expect(empty.one.view.innerHeight).toBe(160 + extra);
    }
  });
});

describe("the probe of a page that a server sends", () => {
  it("tells the height and the fragment", () => {
    const one = start(probeScript());
    one.fire("DOMContentLoaded");
    one.view.location.hash = "#results";
    one.fire("hashchange");
    expect(one.posted).toEqual([{ type: M.height, height: 40 }, { type: M.hash, hash: "start" }, { type: M.hash, hash: "results" }]);
  });

  it("comes first in the head, else after the doctype, and a page with no doctype gets one", () => {
    const tag = `<script>${probeScript()}</script>`;
    expect(withProbe('<!doctype html><html><head lang="en"><title>x</title></head>')).toBe(`<!doctype html><html><head lang="en">${tag}<title>x</title></head>`);
    expect(withProbe("<!DOCTYPE html><p>x</p>", { more: "<i></i>" })).toBe(`<!DOCTYPE html>${tag}<i></i><p>x</p>`);
    expect(withProbe("<p>x</p>", { reset: "body{margin:0}" })).toBe(`<!doctype html><style>body{margin:0}</style>${tag}<p>x</p>`);
    // The text of a script can hold the end of a head.
    expect(withProbe('<!doctype html><script>const t = "</head><body>";</script>')).toBe(`<!doctype html>${tag}<script>const t = "</head><body>";</script>`);
    // A header is not a head, and a head with no end of its tag is not a place.
    expect(withProbe("<!doctype html><header>x</header>")).toBe(`<!doctype html>${tag}<header>x</header>`);
    expect(withProbe("<!doctype html><head lang")).toBe(`<!doctype html>${tag}<head lang`);
  });

  it("reads a hostile page with many starts of a head in linear time", () => {
    const from = performance.now();
    expect(withProbe(`<!doctype html>${"<head ".repeat(100_000)}`)).toContain("splay-frame-height");
    expect(performance.now() - from).toBeLessThan(2000);
  });
});

describe("the check of a message of a frame", () => {
  it("reads each good message, and refuses each bad one", () => {
    expect(readFrameMessage({ type: M.height, height: 10.2 })).toEqual({ type: "height", height: 11 });
    expect(readFrameMessage({ type: M.hash, hash: "#a" })).toEqual({ type: "hash", hash: "a" });
    expect(readFrameMessage({ type: M.ask, n: 1, name: "x", payload: 2 })).toEqual({ type: "ask", n: 1, name: "x", payload: 2 });
    const bad = [null, "x", {}, { type: M.height, height: Infinity }, { type: M.height, height: -1 }, { type: M.height, height: "9" }, { type: M.hash, hash: "x".repeat(401) }, { type: M.ask, name: "x" }, { type: M.fault, name: 1, message: "" }, { type: M.data }];
    for (const data of bad) expect(readFrameMessage(data)).toBe(undefined);
  });
});
