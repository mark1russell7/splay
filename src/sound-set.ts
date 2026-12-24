/**
 * The events that have a sound, and the sets of sounds. A set is data: for each event it has the steps of a synthesizer.
 * There is no sound file. A new set is a new record, and the player does not change.
 *
 * This module imports nothing, and it does not need the DOM types.
 */

/** The events that have a sound, in their order. */
export const SOUND_EVENTS = [
  "touch",
  "let-go",
  "split",
  "join",
  "shape",
  "shift",
  "open",
  "connect",
  "zoom-in",
  "zoom-out",
  "send",
  "reply",
  "run-finished",
  "run-failed",
] as const;

/**
 * An event that has a sound.
 *
 * - `touch` and `let-go`: two pieces touch, or they let go.
 * - `split` and `join`: one piece becomes many, or many become one.
 * - `shape` and `shift`: a piece changes its shape, or it moves.
 * - `open` and `connect`: a piece opens, or two pieces get a line.
 * - `zoom-in` and `zoom-out`: the view goes in or out.
 * - `send` and `reply`: a message goes out, or an answer comes in.
 * - `run-finished` and `run-failed`: a run ends well or badly.
 */
export type SoundEvent = (typeof SOUND_EVENTS)[number];

/** A step of noise: a short burst through a band filter. */
export interface NoiseStep {
  readonly kind: "noise";
  /** The start after the start of the sound, in seconds. */
  readonly at: number;
  /** The middle of the band, in hertz. */
  readonly frequency: number;
  /** The level at the start of the step, above 0 and at most 1. The level falls to nothing at the end. */
  readonly level: number;
  /** The length, in seconds. */
  readonly seconds: number;
}

/** A step of a tone: a sine wave that glides from one frequency to another. */
export interface ToneStep {
  readonly kind: "tone";
  /** The start after the start of the sound, in seconds. */
  readonly at: number;
  /** The frequency at the start, in hertz. */
  readonly from: number;
  /** The frequency after 70 % of the length, in hertz. */
  readonly to: number;
  /** The level at the start of the step, above 0 and at most 1. The level falls to nothing at the end. */
  readonly level: number;
  /** The length, in seconds. */
  readonly seconds: number;
}

/** One step of a sound. The player gives each step one voice. */
export type SoundStep = NoiseStep | ToneStep;

/** The sound of one event. */
export interface Sound {
  /** The steps that make the sound. */
  readonly source: readonly SoundStep[];
  /** The steps of the reverse sound, for a view that goes out. Without them, the two directions have one sound. */
  readonly reverse?: readonly SoundStep[];
  /** The level of the sound in the set, above 0 and at most 1. */
  readonly level: number;
}

/** A set of sounds: one sound for each event. */
export interface SoundSet {
  /** The id, for a stored choice. */
  readonly id: string;
  /** The name for a reader. */
  readonly name: string;
  /** The license of the sounds, as an SPDX id. */
  readonly license: string;
  /** The sound of each event. */
  readonly sounds: Readonly<Record<SoundEvent, Sound>>;
}

const noise = (at: number, frequency: number, level: number, seconds: number): NoiseStep => ({ kind: "noise", at, frequency, level, seconds });
const tone = (at: number, from: number, to: number, level: number, seconds: number): ToneStep => ({ kind: "tone", at, from, to, level, seconds });

const CLICK: readonly SoundStep[] = [noise(0, 3600, 0.9, 0.012), tone(0, 1500, 1200, 0.28, 0.022)];
const KNOCK: readonly SoundStep[] = [noise(0, 1300, 0.9, 0.02), tone(0, 420, 300, 0.4, 0.04)];
const SNAP_OPEN: readonly SoundStep[] = [noise(0, 2600, 0.7, 0.01), noise(0.022, 5200, 1, 0.02), tone(0.022, 620, 300, 0.4, 0.05)];
const SNAP_SHUT: readonly SoundStep[] = [noise(0, 4800, 0.7, 0.01), noise(0.022, 2400, 1, 0.02), tone(0.022, 620, 300, 0.4, 0.05)];

/** The set Clicky: short dry clicks, knocks and snaps. */
export const CLICKY: SoundSet = {
  id: "clicky",
  name: "Clicky",
  license: "MIT",
  sounds: {
    touch: { source: CLICK, level: 1 },
    "let-go": { source: CLICK, level: 1 },
    split: { source: KNOCK, level: 1 },
    join: { source: KNOCK, level: 1 },
    shape: { source: SNAP_OPEN, reverse: SNAP_SHUT, level: 1 },
    shift: { source: SNAP_OPEN, reverse: SNAP_SHUT, level: 1 },
    open: { source: [...KNOCK, noise(0.045, 3600, 0.9, 0.012), tone(0.045, 1500, 1200, 0.28, 0.022)], level: 1 },
    connect: { source: [...CLICK, noise(0.05, 5200, 1, 0.02), tone(0.05, 620, 300, 0.4, 0.05)], level: 1 },
    "zoom-in": { source: SNAP_OPEN, level: 1 },
    "zoom-out": { source: SNAP_SHUT, level: 1 },
    send: { source: [noise(0, 2600, 0.7, 0.012), tone(0.02, 620, 1240, 0.32, 0.07)], level: 1 },
    reply: { source: [...CLICK, tone(0.02, 659, 659, 0.3, 0.09), noise(0.11, 3600, 0.7, 0.012), tone(0.12, 880, 880, 0.3, 0.14)], level: 1 },
    "run-finished": { source: [...CLICK, tone(0, 523, 523, 0.3, 0.09), tone(0.1, 659, 659, 0.3, 0.09), tone(0.2, 784, 784, 0.3, 0.18)], level: 1 },
    "run-failed": { source: [...KNOCK, tone(0, 330, 294, 0.4, 0.12), noise(0.15, 900, 0.8, 0.02), tone(0.15, 220, 165, 0.45, 0.22)], level: 1 },
  },
};

/** The sets of this package, the default first. */
export const SOUND_SETS: readonly SoundSet[] = [CLICKY];

/** The longest sound of a set, in seconds. */
export const LONGEST_SOUND = 1;

/** The largest number of steps of one sound. */
export const MOST_STEPS = 8;

/**
 * This function gives the problems of a set, and an empty list for a good set. Each problem starts with the path of the
 * bad value. A set needs a sound for each event, and the player refuses a set with a problem.
 */
export function soundSetProblems(set: SoundSet): string[] {
  const problems: string[] = [];
  const within = (path: string, value: number, above: number, most: number): void => {
    if (!(value > above && value <= most)) problems.push(`${path}: expected a number above ${above} and at most ${most}, found ${String(value)}`);
  };
  for (const key of ["id", "name", "license"] as const) if (!set[key]) problems.push(`/${key}: expected a text`);
  for (const event of SOUND_EVENTS) {
    const sound: Sound | undefined = set.sounds[event];
    if (sound === undefined) {
      problems.push(`/sounds/${event}: expected a sound`);
      continue;
    }
    within(`/sounds/${event}/level`, sound.level, 0, 1);
    for (const part of ["source", "reverse"] as const) {
      const steps = sound[part];
      if (steps === undefined && part === "reverse") continue;
      const path = `/sounds/${event}/${part}`;
      if (!steps?.length || steps.length > MOST_STEPS) {
        problems.push(`${path}: expected 1 to ${MOST_STEPS} steps`);
        continue;
      }
      steps.forEach((step, i) => {
        within(`${path}/${i}/level`, step.level, 0, 1);
        within(`${path}/${i}/seconds`, step.seconds, 0, LONGEST_SOUND);
        if (!(step.at >= 0 && step.at + step.seconds <= LONGEST_SOUND)) problems.push(`${path}/${i}/at: expected a step that ends in ${LONGEST_SOUND} second`);
        for (const [name, value] of step.kind === "noise" ? [["frequency", step.frequency] as const] : [["from", step.from] as const, ["to", step.to] as const]) {
          within(`${path}/${i}/${name}`, value, 0, 20_000);
        }
      });
    }
  }
  return problems;
}
