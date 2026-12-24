// Tests of the entry /sounds: the set, the player on an offline audio context, and the sounds of a picture that moves.
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { assertSpansEnded, captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ATTR_SOUND_EVENT,
  ATTR_SOUND_REASON,
  CLICKY,
  createSounds,
  motionSounds,
  MOST_VOICES,
  RIPPLE_SECONDS,
  SOUND_EVENTS,
  SOUND_SETS,
  soundSetProblems,
  SOUNDS_DROPPED,
  SOUNDS_PLAYED,
  SOUNDS_START,
  startOnPress,
  type MotionPiece,
  type SoundOptions,
  type Sounds,
  type SoundSet,
} from "../sounds.js";
import { OfflineContext } from "./sound-fixtures.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** This function gives a player that is on, after a press. */
async function playing(options: SoundOptions = {}): Promise<{ sounds: Sounds; context: OfflineContext }> {
  const context = new OfflineContext();
  const sounds = createSounds({ on: true, context: () => context, ...options });
  await sounds.start();
  return { sounds, context };
}

describe("a set of sounds", () => {
  it("has a sound for each event, and its data is JSON", () => {
    for (const set of SOUND_SETS) {
      expect(soundSetProblems(set)).toEqual([]);
      expect(JSON.parse(JSON.stringify(set))).toEqual(set);
      expect(Object.keys(set.sounds).sort()).toEqual([...SOUND_EVENTS].sort());
    }
  });

  it("names the path of each problem, and the player refuses a bad set", () => {
    const { reply: _, ...rest } = CLICKY.sounds;
    const bad = { ...CLICKY, license: "", sounds: { ...rest, touch: { source: [{ kind: "tone", at: 0.9, from: 0, to: 900, level: 2, seconds: 0.4 }], level: 1 }, open: { source: [], level: Number.NaN } } } as unknown as SoundSet;
    expect(soundSetProblems(bad).map((problem) => problem.split(":")[0])).toEqual([
      "/license",
      "/sounds/touch/source/0/level",
      "/sounds/touch/source/0/at",
      "/sounds/touch/source/0/from",
      "/sounds/open/level",
      "/sounds/open/source",
      "/sounds/reply",
    ]);
    expect(() => createSounds({ set: bad })).toThrow(RangeError);
  });

  it("can be a second set with no change of the player", async () => {
    const second: SoundSet = { ...CLICKY, id: "low", name: "Low", sounds: { ...CLICKY.sounds, touch: { source: [{ kind: "tone", at: 0, from: 110, to: 110, level: 0.5, seconds: 0.2 }], level: 1 } } };
    const { sounds, context } = await playing();
    sounds.useSet(second);
    expect([sounds.set.id, sounds.play("touch"), context.sources[0]?.frequency.points[0]?.value]).toEqual(["low", "played", 110]);
  });
});

describe("the player", () => {
  it.each(SOUND_EVENTS)("gives a signal for %s, and none when it is off", async (event) => {
    for (const reverse of [false, true]) {
      const { sounds, context } = await playing();
      expect(sounds.play(event, { reverse })).toBe("played");
      expect(context.peak()).toBeGreaterThan(0.05);
      sounds.turn(false);
      expect([context.peak(), sounds.play(event), context.state]).toEqual([0, "off", "suspended"]);
    }
  });

  it("is off by default, and an off player makes no context and records nothing", async () => {
    const context = vi.fn(() => new OfflineContext());
    const createCounter = vi.fn(() => ({ add: vi.fn() }));
    const sounds = createSounds({ context, telemetry: { meter: { createCounter, createHistogram: vi.fn() } } });
    expect([sounds.on, await sounds.start(), sounds.play("touch"), sounds.playAll([{ event: "touch" }]), context.mock.calls.length]).toEqual([false, false, "off", 0, 0]);
    expect(createCounter.mock.results.flatMap(({ value }) => (value as { add: { mock: { calls: unknown[] } } }).add.mock.calls)).toEqual([]);
  });

  it("plays nothing before a press of the reader, and startOnPress starts it", async () => {
    const context = new OfflineContext();
    const target = new EventTarget();
    const sounds = createSounds({ on: true, context: () => context });
    const stop = startOnPress(target, sounds);
    expect(sounds.play("open")).toBe("locked");
    target.dispatchEvent(new Event("pointerup"));
    await Promise.resolve();
    expect(sounds.play("open")).toBe("played");
    // The system can stop the audio, and the next press starts it again.
    context.state = "interrupted";
    expect(sounds.play("open")).toBe("locked");
    target.dispatchEvent(new Event("keydown"));
    await Promise.resolve();
    expect(sounds.play("open")).toBe("played");
    stop();
    context.state = "interrupted";
    target.dispatchEvent(new Event("click"));
    expect(context.state).toBe("interrupted");
  });

  it("uses the AudioContext of the browser, and sets the type of the audio session to playback", async () => {
    const audioSession = { type: "auto" };
    vi.stubGlobal("AudioContext", OfflineContext);
    vi.stubGlobal("navigator", { audioSession });
    const sounds = createSounds({ on: true });
    expect(audioSession.type).toBe("auto");
    expect([await sounds.start(), audioSession.type, sounds.play("reply")]).toEqual([true, "playback", "played"]);
  });

  it("has a volume, and each level follows it", async () => {
    const { sounds, context } = await playing({ volume: 0.5 });
    sounds.play("open");
    const half = context.peak();
    sounds.setVolume(1);
    expect(context.peak() / half).toBeCloseTo(2, 3);
    sounds.setVolume(-3);
    expect([sounds.volume, context.peak()]).toEqual([0, 0]);
  });

  it("moves each frequency by the pitch, sets the side, and plays the reverse sound", async () => {
    const { sounds, context } = await playing();
    sounds.play("zoom-out");
    sounds.play("shape", { pitch: 2, pan: -3, reverse: true });
    expect(context.sources[2]?.frequency.points[0]?.value).toBe(620);
    expect(context.sources[5]?.frequency.points[0]?.value).toBe(1240);
    expect(context.sides.map((side) => side.pan.value)).toEqual([0, -1]);
    expect(CLICKY.sounds["zoom-out"].source).toEqual(CLICKY.sounds.shape.reverse);
    expect(CLICKY.sounds["zoom-in"].source).toEqual(CLICKY.sounds.shape.source);
  });

  it("ripples the sounds that fall together, and drops a long queue", async () => {
    const { sounds, context } = await playing({ voices: 1000 });
    const outcomes = Array.from({ length: 40 }, () => sounds.play("touch"));
    const played = outcomes.filter((one) => one === "played").length;
    expect([played, outcomes.at(-1)]).toEqual([8, "late"]);
    const starts = context.sources.filter((_, i) => i % 2 === 0).map((source) => source.from);
    for (let i = 1; i < starts.length; i += 1) expect(starts[i]! - starts[i - 1]!).toBeCloseTo(RIPPLE_SECONDS, 6);
  });

  it("holds the bound of the voices and at most 50 sounds in one second, for each order of events", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.tuple(fc.constantFrom(...SOUND_EVENTS), fc.double({ min: 0, max: 0.05, noNaN: true })), { maxLength: 200 }), fc.integer({ min: 8, max: MOST_VOICES }), async (steps, voices) => {
        const { sounds, context } = await playing({ voices });
        const starts: number[] = [];
        for (const [event, wait] of steps) {
          context.currentTime += wait;
          const before = context.sides.length;
          sounds.play(event);
          if (context.sides.length > before) starts.push(context.sources.at(-CLICKY.sounds[event].source.length)!.from);
        }
        expect(context.voices()).toBeLessThanOrEqual(voices);
        for (const start of starts) expect(starts.filter((other) => other >= start && other < start + 1).length).toBeLessThanOrEqual(50);
      }),
      { numRuns: 60 },
    );
  });

  it("closes the audio, and it can start again", async () => {
    const { sounds, context } = await playing();
    sounds.close();
    expect([context.state, sounds.on, sounds.play("touch")]).toEqual(["closed", false, "off"]);
  });
});

describe("the telemetry of the player", () => {
  it("counts the sounds by event and the drops by reason, and gives a span for the start", async () => {
    const captured = captureTelemetry();
    try {
      const telemetry = { tracer: captured.tracerProvider.getTracer("test"), meter: captured.meterProvider.getMeter("test") };
      const context = new OfflineContext();
      const sounds = createSounds({ on: true, context: () => context, telemetry });
      sounds.play("send");
      await sounds.start();
      sounds.play("send");
      sounds.play("send");
      expect((await captured.spans()).map(({ name }) => name)).toEqual([SOUNDS_START]);
      assertSpansEnded(captured);
      const { resourceMetrics } = await captured.metricReader.collect();
      const points = (name: string): unknown[] => resourceMetrics.scopeMetrics.flatMap(({ metrics }) => metrics.filter((metric) => metric.descriptor.name === name).flatMap(({ dataPoints }) => dataPoints.map(({ attributes, value }) => [attributes, value])));
      expect(points(SOUNDS_PLAYED)).toEqual([[{ [ATTR_SOUND_EVENT]: "send" }, 2]]);
      expect(points(SOUNDS_DROPPED)).toEqual([[{ [ATTR_SOUND_EVENT]: "send", [ATTR_SOUND_REASON]: "locked" }, 1]]);
    } finally {
      await captured.shutdown();
    }
  });

  it("tells a failed start in the span and in a warning, and the page goes on", async () => {
    const warn = vi.fn();
    const recordException = vi.fn();
    const setStatus = vi.fn();
    const end = vi.fn();
    const sounds = createSounds({ on: true, logger: { warn }, telemetry: { tracer: { startSpan: () => ({ setAttributes: vi.fn(), setStatus, recordException, end }) } } });
    expect([await sounds.start(), sounds.play("touch")]).toEqual([false, "locked"]);
    expect([warn.mock.calls.length, recordException.mock.calls.length, setStatus.mock.calls, end.mock.calls.length]).toEqual([1, 1, [[{ code: 2 }]], 1]);
  });

  it("plays when the telemetry fails", async () => {
    const warn = vi.fn();
    const fails = (): never => {
      throw new TypeError("no meter");
    };
    const { sounds } = await playing({ logger: { warn }, telemetry: { meter: { createCounter: () => ({ add: fails }), createHistogram: fails }, tracer: { startSpan: fails } } });
    expect([sounds.play("touch"), warn.mock.calls.length]).toEqual(["played", 2]);
  });
});

/** This function gives a row of boxes, moved by `dx`. */
const row = (count: number, dx = 0, more: Partial<MotionPiece> = {}): MotionPiece[] => Array.from({ length: count }, (_, i) => ({ id: `b${i}`, x: 100 + i * 50 + dx, y: 100, w: 40, h: 40, ...more }));
const view = { width: 1000, height: 400 };

describe("the sounds of a picture that moves", () => {
  it("gives no sound for the first frame, for the same frame, and after a reset", () => {
    const tracker = motionSounds();
    expect([tracker.next({ ...view, pieces: row(9) }), tracker.next({ ...view, pieces: row(9) })]).toEqual([[], []]);
    tracker.reset();
    expect(tracker.next({ ...view, pieces: row(3, 500) })).toEqual([]);
  });

  it("snaps one time for each piece in one step, and a small move gives one or two snaps", () => {
    const count = (dx: number): number => {
      const tracker = motionSounds({ most: 100 });
      tracker.next({ ...view, pieces: row(9) });
      return tracker.next({ ...view, pieces: row(9, dx) }).length;
    };
    expect([count(60), count(180)]).toEqual([9, 9]);
    expect(count(9)).toBeGreaterThanOrEqual(1);
    expect(count(9)).toBeLessThanOrEqual(2);
  });

  it("gives the same snaps for one long move in many frames", () => {
    const tracker = motionSounds({ most: 100 });
    let snaps = 0;
    for (let dx = 0; dx <= 120; dx += 4) snaps += tracker.next({ ...view, pieces: row(9, dx) }).filter(({ event }) => event === "shift").length;
    expect(snaps).toBeGreaterThanOrEqual(17);
    expect(snaps).toBeLessThanOrEqual(18);
  });

  it("stays quiet enough in a large picture, and reads a bounded number of pieces", () => {
    const tracker = motionSounds();
    let read = 0;
    const many = function* (dx: number): Generator<MotionPiece> {
      for (const piece of row(5000, dx)) {
        read += 1;
        yield piece;
      }
    };
    tracker.next({ ...view, pieces: many(0) });
    let total = 0;
    for (let dx = 10; dx <= 60; dx += 10) {
      const hits = tracker.next({ ...view, pieces: many(dx) });
      expect(hits.length).toBeLessThanOrEqual(8);
      total += hits.length;
    }
    expect(total).toBeLessThanOrEqual(20);
    expect(read).toBeLessThanOrEqual(7 * 601);
  });

  it("gives one split for the pieces of one parent, one join when they go, and the reverse snap for a view that goes out", () => {
    const tracker = motionSounds();
    const kids = row(3, 0, { parent: "p", depth: 1 }).map((kid) => ({ ...kid, id: `kid ${kid.id}`, y: 200 }));
    tracker.next({ ...view, pieces: row(2) });
    expect(tracker.next({ ...view, pieces: [...row(2), ...kids] }).map(({ event, pitch }) => [event, pitch])).toEqual([["split", 0.99]]);
    expect(tracker.next({ ...view, pieces: row(2), out: true }).map(({ event }) => event)).toEqual(["join"]);
    expect(tracker.next({ ...view, pieces: row(2, 90), out: true }).map(({ event, reverse }) => [event, reverse])).toEqual([["shift", true], ["shift", true]]);
    expect(tracker.next({ ...view, pieces: row(2, 90, { shape: "wide" }) }).map(({ event, reverse }) => [event, reverse])).toEqual([["shape", false], ["shape", false]]);
  });

  it("gives no split and no join for a piece that comes and goes at an edge of the view", () => {
    const tracker = motionSounds();
    const edge: MotionPiece = { id: "edge", x: -5, y: 100, w: 40, h: 40 };
    tracker.next({ ...view, pieces: row(2) });
    expect(tracker.next({ ...view, pieces: [...row(2), edge] })).toEqual([]);
    expect(tracker.next({ ...view, pieces: row(2) })).toEqual([]);
  });
});

describe("the modules of the entry", () => {
  it("import only each other at run time, so a page loads the entry with no bundler", () => {
    for (const name of ["sounds", "sound-set", "sound-player", "sound-motion"]) {
      const text = readFileSync(new URL(`../${name}.ts`, import.meta.url), "utf8");
      const runtime = [...text.matchAll(/^(?:import|export) (?!type )[^;]*? from "([^"]+)";/gm)].map((match) => match[1] ?? "");
      expect(runtime.filter((from) => !/^\.\/sound-[\w-]+\.js$/.test(from))).toEqual([]);
    }
  });
});
