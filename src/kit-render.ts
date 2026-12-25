/**
 * The telemetry of the render of a component that draws again on its own: at new data, at a new time, at a new theme or
 * after the load of its picture. The hosts of the entries `/element` and `/react` measure the mount, the update and the
 * end. They do not see these renders.
 *
 * - Each render gives one span, one point of a counter and one point of a histogram.
 * - The id of the component, the cause and the state are attributes. The count of the marks and the count of the faults go to the span only.
 * - No signal has a value or a name of the data.
 * - With no tracer and no meter, a render records nothing. A fault of the telemetry does not stop a render.
 */

import { errorTypeOf, errorWordsOf, quietly, STATUS_ERROR } from "./kit-quiet.js";
import type { MountAttributes, MountCounter, MountHistogram, MountMeter, MountTelemetry } from "./mount.js";

/** The start of the names of a render, when the host gives none. */
export const RENDER_PREFIX = "splay.component";

/** The cause of a render. `stage` is the load of the parts of a picture, and `context` is a graphics context that goes or comes back. */
export type RenderCause = "create" | "data" | "time" | "theme" | "stage" | "context";

/** The state after a render. `loading` waits for the parts of the picture. `fallback` shows the data as text, because there is no picture. */
export type RenderState = "ready" | "empty" | "fault" | "loading" | "fallback";

/** The facts of one render. */
export interface RenderFacts {
  /** The state after the render. */
  readonly state: RenderState;
  /** The count of the marks that the render drew. */
  readonly marks: number;
  /** The count of the faults of the data. */
  readonly faults: number;
  /** The error that stopped the picture. The caller of the recorder does not get it. */
  readonly error?: unknown;
}

/** The options of `renderRecorder`. */
export interface RenderRecorderOptions {
  /** The start of the names of the span, the metrics and the attributes. The default is `RENDER_PREFIX`. */
  readonly prefix?: string | undefined;
}

/** The names of the telemetry of a render. */
export interface RenderNames {
  readonly span: string;
  /** The counter of the renders. */
  readonly renders: string;
  /** The histogram of the time of one render, in seconds. */
  readonly duration: string;
  /** The attribute with the id of the component. */
  readonly component: string;
  readonly cause: string;
  readonly state: string;
  readonly marks: string;
  readonly faults: string;
}

/** This function gives the names of the telemetry of a render for a prefix. The id has the key of the entries `/element` and `/react`: `<prefix>.name`. */
export const renderNames = (prefix: string = RENDER_PREFIX): RenderNames => ({
  span: `${prefix}.render`,
  renders: `${prefix}.renders`,
  duration: `${prefix}.render.duration`,
  component: `${prefix}.name`,
  cause: `${prefix}.cause`,
  state: `${prefix}.state`,
  marks: `${prefix}.marks`,
  faults: `${prefix}.faults`,
});

/** The limits of the buckets of the time of a render, in seconds. A frame of 60 Hz has 16.7 ms. */
const BUCKETS: readonly number[] = [0.0005, 0.001, 0.0025, 0.005, 0.01, 0.0167, 0.025, 0.05, 0.1, 0.25, 0.5, 1];

interface Instruments {
  readonly renders: MountCounter;
  readonly duration: MountHistogram;
}

/** The instruments of each meter, by the prefix of their names. A meter gets each instrument one time. */
const made = new WeakMap<MountMeter, Map<string, Instruments>>();

function instrumentsOf(meter: MountMeter, prefix: string): Instruments {
  const byPrefix = made.get(meter) ?? new Map<string, Instruments>();
  made.set(meter, byPrefix);
  const known = byPrefix.get(prefix);
  if (known !== undefined) return known;
  const names = renderNames(prefix);
  const instruments: Instruments = {
    renders: meter.createCounter(names.renders, { unit: "{render}", description: "The renders of the components, by id, cause and state." }),
    duration: meter.createHistogram(names.duration, { unit: "s", description: "The time of one render of a component.", advice: { explicitBucketBoundaries: [...BUCKETS] } }),
  };
  byPrefix.set(prefix, instruments);
  return instruments;
}

/** This function gives the function that records each render of one component around its work. An error that `run` throws goes to the caller, after its record. */
export function renderRecorder(id: string, telemetry: MountTelemetry | undefined, options: RenderRecorderOptions = {}): (cause: RenderCause, run: () => RenderFacts) => void {
  const { tracer, meter } = telemetry ?? {};
  const prefix = options.prefix ?? RENDER_PREFIX;
  const names = renderNames(prefix);
  const instruments = meter === undefined ? undefined : quietly(() => instrumentsOf(meter, prefix));
  return (cause, run) => {
    const start: MountAttributes = { [names.component]: id, [names.cause]: cause };
    const span = quietly(() => tracer?.startSpan(names.span, { attributes: start }));
    const from = performance.now();
    const record = ({ state, marks, faults, error }: RenderFacts): void => {
      const seconds = (performance.now() - from) / 1000;
      const point: MountAttributes = { ...start, [names.state]: state, ...(error === undefined ? {} : { "error.type": errorTypeOf(error) }) };
      quietly(() => {
        span?.setAttributes({ ...point, [names.marks]: marks, [names.faults]: faults });
        if (error === undefined) return;
        const words = errorWordsOf(error);
        span?.recordException(error instanceof Error ? error : words);
        span?.setStatus({ code: STATUS_ERROR, message: words });
      });
      quietly(() => instruments?.renders.add(1, point));
      quietly(() => instruments?.duration.record(seconds, point));
      quietly(() => span?.end());
    };
    let facts: RenderFacts;
    try {
      facts = run();
    } catch (error) {
      record({ state: "fault", marks: 0, faults: 0, error });
      throw error;
    }
    record(facts);
  };
}
