// Tests of the clock of a part that moves, and of the telemetry of a component that draws again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prefersCalm, renderNames, renderRecorder, runInView } from "../kit.js";
import { fakeTelemetry } from "./kit-fixtures.js";

describe("the clock of a part", () => {
  let see: (on: boolean) => void = () => undefined;
  let watched = 0;
  const page = { hidden: false };
  beforeEach(() => {
    vi.useFakeTimers();
    watched = 0;
    page.hidden = false;
    vi.stubGlobal("document", page);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("IntersectionObserver", class {
      constructor(run: (entries: { isIntersecting: boolean }[]) => void) { see = (isIntersecting) => run([{ isIntersecting }]); }
      observe(): void { watched += 1; }
      disconnect(): void { watched -= 1; }
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const part = (): { isConnected: boolean } => ({ isConnected: true });
  const start = (el: { isConnected: boolean }, step: () => void): (() => void) => runInView(el as Element, 100, step);

  it("steps only while the part is on the screen and the tab is in view", () => {
    const step = vi.fn();
    const stop = start(part(), step);
    vi.advanceTimersByTime(200);
    expect(step).toHaveBeenCalledTimes(0);
    see(true);
    vi.advanceTimersByTime(300);
    expect(step).toHaveBeenCalledTimes(3);
    page.hidden = true;
    vi.advanceTimersByTime(300);
    page.hidden = false;
    see(false);
    vi.advanceTimersByTime(300);
    expect(step).toHaveBeenCalledTimes(3);
    stop();
    expect([watched, vi.getTimerCount()]).toEqual([0, 0]);
  });

  it("waits for a part that is not in the page yet, and stops when the part leaves the page", () => {
    const step = vi.fn();
    const el = { isConnected: false };
    start(el, step);
    see(true);
    vi.advanceTimersByTime(100);
    el.isConnected = true;
    vi.advanceTimersByTime(100);
    el.isConnected = false;
    vi.advanceTimersByTime(300);
    expect([step.mock.calls.length, watched, vi.getTimerCount()]).toEqual([2, 0, 0]);
  });

  it("starts no clock for a person who asks for less motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }));
    expect(prefersCalm()).toBe(true);
    start(part(), vi.fn())();
    expect([watched, vi.getTimerCount()]).toEqual([0, 0]);
  });

  it("operates in a browser with no observer of the screen", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const step = vi.fn();
    const stop = start(part(), step);
    vi.advanceTimersByTime(100);
    stop();
    expect(step).toHaveBeenCalledTimes(1);
  });
});

describe("the telemetry of a render", () => {
  it("gives one span and two points, and the counts go to the span only", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const record = renderRecorder("chart.line", telemetry);
    record("data", () => ({ state: "ready", marks: 12, faults: 1 }));
    const names = renderNames();
    const point = { "splay.component.name": "chart.line", [names.cause]: "data", [names.state]: "ready" };
    expect(spans).toMatchObject([{ name: "splay.component.render", ended: true, more: { ...point, [names.marks]: 12, [names.faults]: 1 } }]);
    expect(points).toEqual([
      { name: "splay.component.renders", value: 1, attributes: point },
      { name: "splay.component.render.duration", value: expect.any(Number), attributes: point },
    ]);
  });

  it("records the type of an error, for an error in the facts and for an error that the work throws", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const record = renderRecorder("chart.line", telemetry);
    record("stage", () => ({ state: "fallback", marks: 0, faults: 0, error: new TypeError("no graphics") }));
    expect(() => record("data", () => { throw new RangeError("bad data"); })).toThrow("bad data");
    expect(spans.map(({ status, ended }) => [status, ended])).toEqual([[2, true], [2, true]]);
    expect(points.filter(({ name }) => name.endsWith(".renders")).map(({ attributes }) => [attributes?.["splay.component.state"], attributes?.["error.type"]])).toEqual([["fallback", "TypeError"], ["fault", "RangeError"]]);
  });

  it("uses the prefix of the host, and one meter gets each instrument one time", () => {
    const made: string[] = [];
    const meter = {
      createCounter: (name: string) => { made.push(name); return { add: () => undefined }; },
      createHistogram: (name: string) => { made.push(name); return { record: () => undefined }; },
    };
    for (const id of ["a", "b"]) renderRecorder(id, { meter }, { prefix: "shop.part" })("create", () => ({ state: "empty", marks: 0, faults: 0 }));
    expect(made).toEqual(["shop.part.renders", "shop.part.render.duration"]);
  });

  it("does the work with no telemetry, and with a telemetry that fails", () => {
    const work = vi.fn(() => ({ state: "ready", marks: 0, faults: 0 }) as const);
    const fail = (): never => { throw new Error("the telemetry is down"); };
    renderRecorder("a", undefined)("time", work);
    renderRecorder("a", { tracer: { startSpan: fail }, meter: { createCounter: fail, createHistogram: fail } })("time", work);
    expect(work).toHaveBeenCalledTimes(2);
  });
});
