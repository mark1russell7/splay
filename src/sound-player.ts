/**
 * The player of the sounds, on Web Audio. It is off until the page turns it on, and an off player makes no audio context.
 * A browser plays sound only after a press of the reader, so `start` runs in the handler of a press.
 *
 * Sounds that fall together ripple: each one starts at least `RIPPLE_SECONDS` after the one before it. A sound that has to
 * wait too long is dropped, and so is a sound that needs more voices than the bound. Thus a large picture stays cheap.
 *
 * The module does not need the DOM types: `SoundContext` is the part of an `AudioContext` that it uses.
 */

import type { MountCounter, MountLogger, MountTelemetry } from "./mount.js";
import { CLICKY, LONGEST_SOUND, soundSetProblems, type SoundEvent, type SoundSet, type SoundStep } from "./sound-set.js";

/** The time between the starts of two sounds, in seconds. It holds the rate below 50 sounds in one second. */
export const RIPPLE_SECONDS = 0.021;
/** The longest time that a sound waits, in seconds. A sound that has to wait longer is dropped. */
export const LONGEST_WAIT = 0.16;
/** The default bound on the voices that play or wait at one time. */
export const MOST_VOICES = 32;

/** The counter of the sounds that play. */
export const SOUNDS_PLAYED = "splay.sounds.played";
/** The counter of the sounds that are dropped while the player is on. */
export const SOUNDS_DROPPED = "splay.sounds.dropped";
/** The span of the start of the audio. */
export const SOUNDS_START = "splay.sounds.start";
/** The attribute with the event of a sound. */
export const ATTR_SOUND_EVENT = "splay.sound.event";
/** The attribute with the reason of a drop: `locked`, `late` or `voices`. */
export const ATTR_SOUND_REASON = "splay.sound.reason";

/** A value of an audio node that changes over time. */
export interface SoundParam {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}

/** An audio node. */
export interface SoundNode {
  connect(to: SoundNode): unknown;
}

/** An audio node that starts and stops. */
export interface SoundSource extends SoundNode {
  start(time: number): void;
  stop(time: number): void;
}

/** The part of an `AudioContext` that the player uses. An `OfflineAudioContext` has the same nodes. */
export interface SoundContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: SoundNode;
  createGain(): SoundNode & { readonly gain: SoundParam };
  createOscillator(): SoundSource & { readonly frequency: SoundParam };
  createBufferSource(): SoundSource & { buffer: unknown };
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): { readonly length: number; [index: number]: number } };
  createBiquadFilter(): SoundNode & { type: string; readonly frequency: SoundParam; readonly Q: SoundParam };
  createStereoPanner(): SoundNode & { readonly pan: SoundParam };
  createDynamicsCompressor(): SoundNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

/** The place and the note of one sound. */
export interface SoundNote {
  /** The factor of each frequency. The default is 1. */
  readonly pitch?: number;
  /** The side: -1 is left and 1 is right. The default is 0. */
  readonly pan?: number;
  /** True plays the reverse sound, when the set has one. */
  readonly reverse?: boolean;
}

/** One sound to play. */
export interface SoundHit extends SoundNote {
  readonly event: SoundEvent;
}

/**
 * The outcome of one sound: it plays, or the player is off, or no press started the audio, or the sound has to wait too
 * long, or there is no free voice.
 */
export type SoundOutcome = "played" | "off" | "locked" | "late" | "voices";

/** The options of a player. */
export interface SoundOptions {
  /** The set. The default is `CLICKY`. */
  readonly set?: SoundSet;
  /** True starts with the player on. The default is false. The first sound still needs a press. */
  readonly on?: boolean;
  /** The volume, from 0 to 1. The default is 1. */
  readonly volume?: number;
  /** The bound on the voices. The default is `MOST_VOICES`. */
  readonly voices?: number;
  /** This function makes the audio context. The default is a new `AudioContext` of the browser. */
  readonly context?: () => SoundContext;
  /** The tracer and the meter of the page. */
  readonly telemetry?: MountTelemetry | undefined;
  /** The logger of the warnings. */
  readonly logger?: MountLogger | undefined;
}

/** A player of sounds. */
export interface Sounds {
  /** This property tells if the player is on. */
  readonly on: boolean;
  /** The volume, from 0 to 1. */
  readonly volume: number;
  /** The set. */
  readonly set: SoundSet;
  /** This function turns the player on or off. Off is silent at once. */
  turn(on: boolean): void;
  /** This function sets the volume, from 0 to 1. */
  setVolume(volume: number): void;
  /** This function takes a different set. It throws a `RangeError` for a set with a problem. */
  useSet(set: SoundSet): void;
  /** This function starts the audio. Call it in the handler of a press. The answer tells if the audio runs. An off player starts nothing. */
  start(): Promise<boolean>;
  /** This function plays the sound of an event, and tells the outcome. */
  play(event: SoundEvent, note?: SoundNote): SoundOutcome;
  /** This function plays many sounds in their order. The answer is the number of sounds that play. */
  playAll(hits: Iterable<SoundHit>): number;
  /** This function turns the player off and frees the audio. */
  close(): void;
}

/** The target of the presses of a page. The global `document` of a browser fits this type. */
export interface PressTarget {
  addEventListener(type: string, listener: () => void, options?: { readonly capture?: boolean; readonly passive?: boolean }): void;
  removeEventListener(type: string, listener: () => void, options?: { readonly capture?: boolean }): void;
}

/** The part of the globals of a browser that the default context uses. */
interface Browser {
  readonly AudioContext?: new () => SoundContext;
  readonly navigator?: { readonly audioSession?: { type: string } };
}

const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The gain of the output at full volume. The compressor after it holds the peaks. */
const FULL_GAIN = 1.5;
/** The level at which a step is silent. An exponential ramp cannot end at 0. */
const SILENT = 0.0001;

function browserContext(): SoundContext {
  const { AudioContext } = globalThis as unknown as Browser;
  if (AudioContext === undefined) throw new Error("This browser has no AudioContext.");
  return new AudioContext();
}

/** This function puts one step into the context. The answer is the time at which its voice ends. */
function playStep(context: SoundContext, out: SoundNode, noise: unknown, step: SoundStep, start: number, pitch: number, level: number): number {
  const at = start + step.at;
  const end = at + step.seconds;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(step.level * level, at);
  envelope.gain.exponentialRampToValueAtTime(SILENT, end);
  envelope.connect(out);
  let source: SoundSource;
  if (step.kind === "noise") {
    const burst = context.createBufferSource();
    burst.buffer = noise;
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = step.frequency * pitch;
    band.Q.value = 1.6;
    burst.connect(band);
    band.connect(envelope);
    source = burst;
  } else {
    const wave = context.createOscillator();
    wave.frequency.setValueAtTime(step.from * pitch, at);
    wave.frequency.exponentialRampToValueAtTime(step.to * pitch, at + step.seconds * 0.7);
    wave.connect(envelope);
    source = wave;
  }
  source.start(at);
  source.stop(end + 0.01);
  return end + 0.01;
}

/** The noise of a context: as long as the longest sound. */
function noiseOf(context: SoundContext): unknown {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * LONGEST_SOUND), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** This function makes a player. The player is off, unless the option `on` is true. */
export function createSounds(options: SoundOptions = {}): Sounds {
  const { telemetry, logger, context: make = browserContext, voices: mostVoices = MOST_VOICES } = options;
  let set = CLICKY;
  let on = options.on === true;
  let volume = clamp(options.volume ?? 1, 0, 1);
  let audio: { readonly context: SoundContext; readonly out: ReturnType<SoundContext["createGain"]>; readonly noise: unknown } | undefined;
  let next = 0;
  let ends: number[] = [];

  const watched = (run: () => void): void => {
    try {
      run();
    } catch (error) {
      logger?.warn("The telemetry of the sounds failed.", { "error.type": error instanceof Error ? error.name : typeof error });
    }
  };
  let played: MountCounter | undefined;
  let dropped: MountCounter | undefined;
  watched(() => {
    played = telemetry?.meter?.createCounter(SOUNDS_PLAYED, { unit: "{sound}", description: "The sounds that play, by event." });
    dropped = telemetry?.meter?.createCounter(SOUNDS_DROPPED, { unit: "{sound}", description: "The sounds that are dropped while the sounds are on, by event and reason." });
  });

  const level = (): void => {
    if (audio !== undefined) audio.out.gain.value = on ? volume * FULL_GAIN : 0;
  };
  const drop = (event: SoundEvent, reason: "locked" | "late" | "voices"): SoundOutcome => {
    watched(() => dropped?.add(1, { [ATTR_SOUND_EVENT]: event, [ATTR_SOUND_REASON]: reason }));
    return reason;
  };

  const player: Sounds = {
    get on() {
      return on;
    },
    get volume() {
      return volume;
    },
    get set() {
      return set;
    },
    turn(value) {
      if (on === value) return;
      on = value;
      level();
      if (!on) void audio?.context.suspend().catch(() => undefined);
    },
    setVolume(value) {
      volume = clamp(value, 0, 1);
      level();
    },
    useSet(value) {
      const problems = soundSetProblems(value);
      if (problems.length > 0) throw new RangeError(`The set of sounds has a problem: ${problems.join("; ")}`);
      set = value;
    },
    async start() {
      if (!on) return false;
      if (audio?.context.state === "running") return true;
      let failure: unknown;
      try {
        // On an iPhone, this type plays the sounds when the silent switch is on.
        const session = (globalThis as unknown as Browser).navigator?.audioSession;
        if (session !== undefined) session.type = "playback";
        if (audio === undefined) {
          const context = make();
          const out = context.createGain();
          const limit = context.createDynamicsCompressor();
          out.connect(limit);
          limit.connect(context.destination);
          audio = { context, out, noise: noiseOf(context) };
          level();
        }
        await audio.context.resume();
      } catch (error) {
        failure = error;
      }
      const runs = failure === undefined && audio?.context.state === "running";
      watched(() => {
        const span = telemetry?.tracer?.startSpan(SOUNDS_START, { attributes: { "splay.sound.state": audio?.context.state ?? "none" } });
        if (failure !== undefined) {
          span?.recordException(failure instanceof Error ? failure : String(failure));
          span?.setStatus({ code: 2 });
        }
        span?.end();
      });
      if (failure !== undefined) logger?.warn("The audio of the page did not start.", { "error.type": failure instanceof Error ? failure.name : typeof failure });
      return runs;
    },
    play(event, note = {}) {
      if (!on) return "off";
      if (audio?.context.state !== "running") return drop(event, "locked");
      const { context, out, noise } = audio;
      const now = context.currentTime + 0.004;
      const at = Math.max(now, next);
      if (at - now > LONGEST_WAIT) return drop(event, "late");
      const sound = set.sounds[event];
      const steps = note.reverse === true ? (sound.reverse ?? sound.source) : sound.source;
      ends = ends.filter((end) => end > context.currentTime);
      if (ends.length + steps.length > mostVoices) return drop(event, "voices");
      next = at + RIPPLE_SECONDS;
      const side = context.createStereoPanner();
      side.pan.value = clamp(note.pan ?? 0, -1, 1);
      side.connect(out);
      for (const step of steps) ends.push(playStep(context, side, noise, step, at, note.pitch ?? 1, sound.level));
      watched(() => played?.add(1, { [ATTR_SOUND_EVENT]: event }));
      return "played";
    },
    playAll(hits) {
      if (!on) return 0;
      let count = 0;
      for (const { event, ...note } of hits) if (player.play(event, note) === "played") count += 1;
      return count;
    },
    close() {
      on = false;
      level();
      void audio?.context.close().catch(() => undefined);
      audio = undefined;
      ends = [];
      next = 0;
    },
  };
  if (options.set !== undefined) player.useSet(options.set);
  return player;
}

/** The events of a page that a browser takes as a press of the reader. */
const PRESSES = ["pointerup", "keydown", "click"] as const;

/**
 * This function starts the audio at a press of the reader, for a player that is on from a stored choice. It also starts
 * the audio again after the system stops it, for example after a call. The answer ends the watch.
 */
export function startOnPress(target: PressTarget, sounds: Pick<Sounds, "start">): () => void {
  const press = (): void => void sounds.start();
  for (const type of PRESSES) target.addEventListener(type, press, { capture: true, passive: true });
  return () => {
    for (const type of PRESSES) target.removeEventListener(type, press, { capture: true });
  };
}
