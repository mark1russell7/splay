/**
 * The mount contract of a component: the types between a host and the live module that a record names. A host gives an
 * element and the input. The module draws into the element, and it gives the functions `update` and `destroy`.
 *
 * This module has only types. It has no dependency, and it does not need the DOM types: the host names the type of its
 * element. The entry `/catalog` exports these types.
 */

/** The logger of the warnings of a component. A component calls only `warn`. */
export interface MountLogger {
  /** This function records one warning with its attributes. It does not throw. */
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}

/** The attributes of a span or of a metric point of a component. */
export type MountAttributes = Readonly<Record<string, string | number>>;

/** The part of an OpenTelemetry span that a component uses. */
export interface MountSpan {
  /** This function adds attributes to the span. */
  setAttributes(attributes: MountAttributes): unknown;
  /** This function sets the status of the span. */
  setStatus(status: { readonly code: number; readonly message?: string }): unknown;
  /** This function records an exception on the span. */
  recordException(exception: Error | string): unknown;
  /** This function ends the span. */
  end(): void;
}

/** The part of an OpenTelemetry tracer that a component uses. */
export interface MountTracer {
  /** This function starts a span. */
  startSpan(name: string, options?: { readonly attributes?: MountAttributes }): MountSpan;
}

/** The part of an OpenTelemetry counter that a component uses. */
export interface MountCounter {
  /** This function adds a value to the counter. */
  add(value: number, attributes?: MountAttributes): void;
}

/** The part of an OpenTelemetry histogram that a component uses. */
export interface MountHistogram {
  /** This function records one value. */
  record(value: number, attributes?: MountAttributes): void;
}

/** The description of a metric of a component. */
export interface MountMetricOptions {
  /** The unit of the metric, for example `s`. */
  readonly unit?: string;
  /** One sentence about the metric. */
  readonly description?: string;
  /** The advice for the buckets of a histogram. */
  readonly advice?: { readonly explicitBucketBoundaries?: number[] };
}

/** The part of an OpenTelemetry meter that a component uses. */
export interface MountMeter {
  /** This function makes a counter. */
  createCounter(name: string, options?: MountMetricOptions): MountCounter;
  /** This function makes a histogram. */
  createHistogram(name: string, options?: MountMetricOptions): MountHistogram;
}

/** The tracer and the meter of a page. An OpenTelemetry tracer and meter fit these types. */
export interface MountTelemetry {
  /** The tracer. */
  readonly tracer?: MountTracer | undefined;
  /** The meter. */
  readonly meter?: MountMeter | undefined;
}

/** The input that a host gives to a mount. */
export interface MountInput<Props = unknown, Rows = unknown> {
  /** The props. They pass the JSON Schema of the record. */
  readonly props?: Props | null | undefined;
  /** The rows: the data of a shape that the record accepts, after its check. A component with no data gets none. */
  readonly rows?: Rows | null | undefined;
  /** This function gets each event of the component. The record names the events in `actions`. */
  readonly emit: (event: string, payload?: unknown) => void;
  /** The color scheme of the page at the mount. */
  readonly theme: "light" | "dark";
  /** The logger of the warnings of the component. It is optional. */
  readonly logger?: MountLogger | undefined;
  /** The tracer and the meter of the page. It is optional. With no telemetry, a component records nothing. */
  readonly telemetry?: MountTelemetry | undefined;
}

/** A component in the element of a host, after its mount. */
export interface Mounted<Props = unknown, Rows = unknown> {
  /** This function shows new rows and new props. A prop that the new props do not have gets its default again. */
  update(rows: Rows | null | undefined, props?: Props | null): void;
  /** This function removes the component from the page, with its timers, its observers and its listeners. */
  destroy(): void;
}

/**
 * The function that a module exports for a component: the export that `module` of a record names. It draws into `el`
 * at once. `El` is the type of the element of the host, for example `HTMLElement`. Give it: a module that needs an
 * element does not fit the default `unknown`.
 */
export type Mount<Props = unknown, Rows = unknown, El = unknown> = (el: El, input: MountInput<Props, Rows>) => Mounted<Props, Rows>;
