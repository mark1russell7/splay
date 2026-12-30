// Tests of the frames of a page and of the component of a framed document, with a fake page and a fake telemetry.
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkCatalog, checkRecordTests } from "../catalog.js";
import * as entry from "../frame.js";
import { FakeEl, fakeTelemetry } from "./kit-fixtures.js";

const { DOCUMENT_ID, documentMount, documentProblem, documentWords, FRAME_ASK, FRAME_COMPONENTS, FRAME_FAULTS, FRAME_MESSAGES: M, FRAME_START, sandboxFrame } = entry;

/** A fake frame: an element with a window that keeps its messages. */
class FakeFrame extends FakeEl {
  isConnected: boolean = true;
  title: string = "";
  srcdoc: string = "";
  readonly got: Record<string, unknown>[] = [];
  readonly contentWindow: { postMessage(message: Record<string, unknown>): void } = { postMessage: (message) => { structuredClone(message); this.got.push(message); } };
  remove(): void { this.isConnected = false; }
}

let view: EventTarget & { innerHeight: number };
let frames: FakeFrame[];
let root: { dataset: Record<string, string> };
let observers: { run: (entries: unknown[]) => void; on: Set<unknown> }[];
let changeTheme: () => void;

beforeEach(() => {
  frames = [];
  observers = [];
  changeTheme = () => undefined;
  root = { dataset: {} };
  view = Object.assign(new EventTarget(), { innerHeight: 800, matchMedia: () => new EventTarget() });
  const page = {
    documentElement: root,
    defaultView: view,
    createElement: (tag: string) => {
      if (tag !== "iframe") return new FakeEl(tag);
      frames.push(new FakeFrame(tag));
      return frames.at(-1);
    },
  };
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", page);
  vi.stubGlobal("MutationObserver", class {
    constructor(run: () => void) { changeTheme = run; }
    observe(): void { /* the test calls it */ }
    disconnect(): void { changeTheme = () => undefined; }
  });
  vi.stubGlobal("ResizeObserver", class {
    readonly one: (typeof observers)[number];
    constructor(run: (entries: unknown[]) => void) { observers.push(this.one = { run, on: new Set() }); }
    observe(el: unknown): void { this.one.on.add(el); }
    unobserve(el: unknown): void { this.one.on.delete(el); }
    disconnect(): void { this.one.on.clear(); }
  });
});
afterEach(() => {
  // A frame that left the page ends at the next message, so no test leaves a frame for the next one.
  for (const frame of frames) { say(frame, { type: M.ready }); frame.isConnected = false; }
  say(undefined, {});
  vi.unstubAllGlobals();
});

/** This function sends a message to the page from the window of a frame. */
const say = (frame: FakeFrame | undefined, data: unknown): void => void view.dispatchEvent(Object.assign(new Event("message"), { data, source: frame?.contentWindow }));
const last = (): FakeFrame => frames.at(-1) as FakeFrame;
const turn = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });

describe("a sandboxed frame", () => {
  it("has no right to the origin of the page", () => {
    sandboxFrame("<p>x</p>", { title: "A reply", className: "reply" });
    expect(last().getAttribute("sandbox")).toBe("allow-scripts allow-forms allow-popups");
    expect([last().title, last().getAttribute("referrerpolicy"), last().srcdoc.includes("<body><p>x</p></body>")]).toEqual(["A reply", "no-referrer", true]);
  });

  it("gets the rights and the policy of its rules, and a bad rule makes no frame", () => {
    sandboxFrame("<p>x</p>", { title: "A reply", rules: entry.CLOSED_FRAME_RULES });
    expect(last().getAttribute("sandbox")).toBe("allow-scripts");
    expect(last().srcdoc).toContain("content=\"default-src 'none'");
    const count = frames.length;
    expect(() => sandboxFrame("<p>x</p>", { title: "A reply", rules: { rights: ["allow-same-origin"] } as never })).toThrow("/rights/0");
    expect(frames).toHaveLength(count);
  });

  it("follows the height of its content between its limits, and only for its own window", () => {
    sandboxFrame("", { title: "a", minHeight: 100, maxHeight: 500 });
    const first = last();
    sandboxFrame("", { title: "b", full: true });
    const second = last();
    for (const height of [300, 10, 9000]) say(first, { type: M.height, height });
    expect([first.style["height"], second.style["height"]]).toEqual(["500px", undefined]);
    say(first, { type: M.height, height: 10 });
    say(second, { type: M.height, height: 9000 });
    say(second, { type: M.height, height: "1" });
    expect([first.style["height"], second.style["height"]]).toEqual(["102px", "9002px"]);
  });

  it("gets the theme and the data when its script starts, and then each change", () => {
    root.dataset["theme"] = "dark";
    const { setData } = sandboxFrame("", { title: "a", data: 1 });
    setData(2);
    expect(last().got).toEqual([]);
    say(last(), { type: M.ready });
    setData(3);
    root.dataset["theme"] = "light";
    changeTheme();
    expect(last().got).toEqual([{ type: M.theme, theme: "dark" }, { type: M.data, data: 2 }, { type: M.data, data: 3 }, { type: M.theme, theme: "light" }]);
  });

  it("measures again after a new width", () => {
    sandboxFrame("", { title: "a" });
    const width = (px: number): void => observers[0]?.run([{ target: last(), contentRect: { width: px } }]);
    width(300);
    say(last(), { type: M.ready });
    last().got.length = 0;
    width(300);
    width(400);
    expect(last().got).toEqual([{ type: M.measure }]);
  });

  it("gets the answer of the page or its error, and each answer has a span and its duration", async () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const warn = vi.fn();
    const answer = async (name: string, payload: unknown): Promise<unknown> => {
      if (name === "fail") throw new RangeError("Not today.");
      return name === "copy" ? () => undefined : payload;
    };
    sandboxFrame("", { title: "a", answer, telemetry, logger: { warn } });
    ["echo", "fail", "copy"].forEach((name, i) => say(last(), { type: M.ask, n: i + 1, name, payload: "secret" }));
    await turn();
    expect(last().got).toMatchObject([{ n: 1, ok: true, result: "secret" }, { n: 2, ok: false, error: "Not today." }, { n: 3, ok: false }]);
    expect(points.map(({ name, attributes }) => [name, attributes])).toMatchObject([[FRAME_ASK, {}], [FRAME_ASK, { "error.type": "RangeError" }], [FRAME_ASK, { "error.type": expect.any(String) }]]);
    expect(spans.map(({ name, ended, status }) => [name, ended, status])).toEqual([["splay.frame ask", true, undefined], ["splay.frame ask", true, 2], ["splay.frame ask", true, 2]]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify([spans, points, warn.mock.calls])).not.toMatch(/secret|echo/);
  });

  it("refuses a request when the page has no answer", async () => {
    sandboxFrame("", { title: "a" });
    say(last(), { type: M.ask, n: 1, name: "x" });
    await turn();
    expect(last().got).toEqual([{ type: M.answer, n: 1, ok: false, error: "This page takes no requests." }]);
  });

  it("records its start one time, and each fault", () => {
    const { telemetry, points } = fakeTelemetry();
    const warn = vi.fn();
    sandboxFrame("", { title: "a", telemetry, logger: { warn } });
    say(last(), { type: M.ready });
    say(last(), { type: M.ready });
    say(last(), { type: M.fault, name: "TypeError", message: "x is not a function" });
    say(last(), { type: M.fault, name: "SecurityPolicyViolation", message: "The rules of the frame refused a load: img-src." });
    expect(points.map(({ name, attributes }) => [name, attributes?.["splay.frame.fault"]])).toEqual([[FRAME_START, undefined], [FRAME_FAULTS, "script"], [FRAME_FAULTS, "load"]]);
    expect(warn.mock.calls).toEqual([
      ["A script of a frame failed: x is not a function", { "error.type": "TypeError" }],
      ["The rules of the frame refused a load: img-src.", { "error.type": "SecurityPolicyViolation" }],
    ]);
  });

  it("keeps its last data when the new data cannot be sent", () => {
    const warn = vi.fn();
    const { setData } = sandboxFrame("", { title: "a", logger: { warn } });
    say(last(), { type: M.ready });
    setData(() => undefined);
    expect([last().got.length, warn.mock.calls.length]).toEqual([1, 1]);
  });

  it("ends its watch of the page with the last frame, by a close or by a frame that left the page", () => {
    const { close } = sandboxFrame("", { title: "a" });
    sandboxFrame("", { title: "b" });
    const [first, second] = frames as [FakeFrame, FakeFrame];
    close();
    expect([first.isConnected, observers.length, observers[0]?.on.size]).toEqual([false, 1, 1]);
    say(second, { type: M.ready });
    second.isConnected = false;
    say(undefined, {});
    expect(observers[0]?.on.size).toBe(0);
    say(second, { type: M.height, height: 90 });
    expect(second.style["height"]).toBe(undefined);
    sandboxFrame("", { title: "c" });
    expect(observers.length).toBe(2);
  });
});

/** This function mounts a framed document, and gives its element, its events, its warnings and its handle. */
function show(props: unknown) {
  const el = Object.assign(new FakeEl("div"), { ownerDocument: document });
  const events: [string, unknown][] = [];
  const warn = vi.fn();
  const made = documentMount(el as unknown as HTMLElement, { props: props as entry.DocumentProps, emit: (event, payload) => void events.push([event, payload]), theme: "dark", logger: { warn } });
  return { el, events, warn, update: (next: unknown) => made.update(null, next as entry.DocumentProps), destroy: () => made.destroy() };
}

describe("the component of a framed document", () => {
  it("has a good record that names the mount and the words of the entry", () => {
    const checked = checkCatalog(FRAME_COMPONENTS);
    expect(checked.tag === "err" ? checked.error : []).toEqual([]);
    const { exports } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { exports: Record<string, { import?: string }> };
    for (const record of FRAME_COMPONENTS) {
      expect(checkRecordTests(record)).toEqual([]);
      for (const address of [record.module, record.text]) {
        expect(address?.href.replace("/shared/splay/", "./dist/")).toBe(exports["./frame"]?.import);
        expect(typeof (entry as Record<string, unknown>)[address?.export ?? ""]).toBe("function");
      }
      for (const { props } of [record.preview, ...record.tests.fit]) expect(documentProblem(props as entry.DocumentProps)).toBe(undefined);
    }
  });

  it("shows its words and a sandboxed frame at its fragment", () => {
    const { el } = show({ title: "Third quarter", facts: [{ name: "Day", value: "2026-10-01" }], about: "The results", src: "/reports/q3/", hash: "net income", link: { href: "/reports/", label: "Each report" } });
    expect(el.textContent).toBe("Third quarterDay2026-10-01The resultsEach report");
    expect((el.kids[0] as FakeEl).getAttribute("data-component")).toBe(DOCUMENT_ID);
    expect([last().getAttribute("src"), last().getAttribute("sandbox"), last().getAttribute("title"), last().style["height"]]).toEqual(["/reports/q3/#net%20income", "allow-scripts allow-forms allow-popups", "Third quarter", "240px"]);
    last().fire("load");
    expect(last().got).toEqual([{ type: M.theme, theme: "dark" }]);
  });

  it("tells the height and the fragment of its page, one time each", () => {
    const { events, destroy } = show({ title: "a", src: "/a/", maxHeight: 1000 });
    const { length } = events;
    for (const data of [{ type: M.height, height: 500 }, { type: M.height, height: 500 }, { type: M.height, height: 5000 }, { type: M.hash, hash: "x" }, { type: M.hash, hash: "x" }]) say(last(), data);
    expect(events.slice(length)).toEqual([["height", { height: 502 }], ["height", { height: 1000 }], ["hash", { hash: "x" }]]);
    destroy();
    say(last(), { type: M.height, height: 300 });
    expect(events).toHaveLength(length + 3);
  });

  it("keeps the frame for new words, and loads a new address", () => {
    const { el, update } = show({ title: "a", src: "/a/" });
    say(last(), { type: M.height, height: 700 });
    update({ title: "b", src: "/a/" });
    expect([frames.length, last().getAttribute("title"), last().style["height"], el.textContent]).toEqual([1, "b", "702px", "b"]);
    update({ title: "b", src: "/b/" });
    expect([frames.length, last().getAttribute("src")]).toEqual([2, "/b/"]);
    update({ title: "b" });
    expect(el.querySelector("iframe.k-doc-frame")).toBe(null);
  });

  it("draws no address of a script, with a warning and a note", () => {
    for (const props of [{ title: "a", src: "javascript:alert(1)" }, { title: "a", src: "//example.com/" }, { title: "a", link: { href: "javascript:alert(1)", label: "x" } }, { src: "/a/" }, null, { title: "a", facts: [null] }]) {
      const { el, warn } = show(props);
      expect([frames.length, warn.mock.calls.length, el.textContent]).toEqual([0, 1, "This document cannot be shown. Its block has a wrong prop."]);
    }
  });

  it("gives its words for a search", () => {
    expect(documentWords({ title: "a", facts: [{ name: "Day", value: "today" }], about: "b", src: "/x/" })).toEqual(["a", "Day: today", "b"]);
    expect(documentWords(null)).toEqual([]);
  });
});

describe("the modules of the entry", () => {
  it("import only modules of the frame, of the kit and of the DOM helpers at run time, so a page loads the entry with no bundler", () => {
    const folder = new URL("../", import.meta.url);
    const names = readdirSync(folder).filter((name) => /^frame.*\.ts$/.test(name));
    expect(names).toContain("frame.ts");
    for (const name of names) {
      const runtime = [...readFileSync(new URL(name, folder), "utf8").matchAll(/^(?:import|export) (?!type )[^;]*? from "([^"]+)";/gm)].map((match) => match[1]);
      expect(runtime.filter((from) => !/^\.\/(?:dom|(?:frame|kit)-[\w-]+)\.js$/.test(from ?? ""))).toEqual([]);
    }
  });
});
