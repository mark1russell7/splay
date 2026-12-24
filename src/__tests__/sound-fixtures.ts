/**
 * A small offline audio context for Node.js, which has no Web Audio. It renders the nodes that the player makes into one
 * channel. The site check does the same tests with the `OfflineAudioContext` of a browser.
 */
import type { SoundContext, SoundNode, SoundParam } from "../sounds.js";

const RATE = 16_000;

class Param implements SoundParam {
  value: number;
  readonly points: { value: number; time: number; ramp: boolean }[] = [];
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): void {
    this.points.push({ value, time, ramp: false });
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    if (!(value > 0)) throw new RangeError("an exponential ramp ends above 0");
    this.points.push({ value, time, ramp: true });
  }
  at(time: number): number {
    let last: { value: number; time: number } | undefined;
    for (const point of this.points) {
      if (point.time > time) return point.ramp && last !== undefined ? last.value * (point.value / last.value) ** ((time - last.time) / (point.time - last.time)) : (last?.value ?? this.value);
      last = point;
    }
    return last?.value ?? this.value;
  }
}

/** A node: its inputs, and the function that makes its samples from the sum of them. */
class Node implements SoundNode {
  readonly inputs: Node[] = [];
  readonly gain: Param = new Param(1);
  readonly frequency: Param = new Param(350);
  readonly Q: Param = new Param(1);
  readonly pan: Param = new Param(0);
  type = "";
  buffer: unknown = null;
  from: number = Infinity;
  to: number = Infinity;
  readonly #make: (node: Node, input: Float32Array) => Float32Array;
  constructor(make: (node: Node, input: Float32Array) => Float32Array) {
    this.#make = make;
  }
  connect(to: SoundNode): void {
    (to as Node).inputs.push(this);
  }
  start(time: number): void {
    this.from = time;
  }
  stop(time: number): void {
    this.to = time;
  }
  render(length: number): Float32Array {
    const sum = new Float32Array(length);
    for (const input of this.inputs) input.render(length).forEach((value, i) => (sum[i]! += value));
    return this.#make(this, sum);
  }
}

/** An offline context that a test renders. `state` starts as `suspended`, and `resume` starts it, as a press does. */
export class OfflineContext implements SoundContext {
  currentTime = 0;
  state = "suspended";
  readonly sampleRate: number = RATE;
  readonly destination: Node = new Node((_, input) => input);
  readonly sources: Node[] = [];
  readonly sides: Node[] = [];
  createGain = (): Node => new Node((node, input) => input.map((value, i) => value * node.gain.at(i / RATE)));
  createDynamicsCompressor = (): Node => new Node((_, input) => input);
  createStereoPanner = (): Node => {
    const side = new Node((_, input) => input);
    this.sides.push(side);
    return side;
  };
  createBiquadFilter = (): Node =>
    new Node((node, input) => {
      const w = (2 * Math.PI * node.frequency.value) / RATE;
      const alpha = Math.sin(w) / (2 * node.Q.value);
      const out = new Float32Array(input.length);
      for (let i = 0; i < input.length; i += 1) out[i] = (alpha * (input[i]! - (input[i - 2] ?? 0)) + 2 * Math.cos(w) * (out[i - 1] ?? 0) - (1 - alpha) * (out[i - 2] ?? 0)) / (1 + alpha);
      return out;
    });
  createOscillator = (): Node => {
    let phase = 0;
    return this.#source((node, time, i) => Math.sin((phase = (i === 0 ? 0 : phase) + (2 * Math.PI * node.frequency.at(time)) / RATE)));
  };
  createBufferSource = (): Node => this.#source((node, _, i) => (node.buffer as Float32Array)[i] ?? 0);
  createBuffer = (_channels: number, length: number): { getChannelData(): Float32Array } => {
    const data = new Float32Array(length);
    return Object.assign(data, { getChannelData: () => data });
  };
  resume = async (): Promise<void> => void (this.state = "running");
  suspend = async (): Promise<void> => void (this.state = "suspended");
  close = async (): Promise<void> => void (this.state = "closed");

  #source(sample: (node: Node, time: number, index: number) => number): Node {
    const node = new Node((self, out) => {
      const first = Math.ceil(self.from * RATE);
      for (let i = first; i < Math.min(out.length, self.to * RATE); i += 1) out[i] = sample(self, i / RATE, i - first);
      return out;
    });
    this.sources.push(node);
    return node;
  }

  /** The largest sample of the output from one time to another. */
  peak(from = 0, to = 1.2): number {
    return this.destination
      .render(Math.ceil(to * RATE))
      .subarray(Math.floor(from * RATE))
      .reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  }

  /** The largest number of voices that sound at one time. */
  voices(): number {
    return Math.max(0, ...this.sources.map((one) => this.sources.filter((other) => other.from <= one.from && other.to > one.from).length));
  }
}
