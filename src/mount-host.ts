/**
 * The host of one mounted component: the part that the entries `/element` and `/react` share. It starts the module, it
 * gives new facts to `update`, and it ends the component. This module is internal: no entry exports it.
 */

import type { Mount, MountAttributes, MountHistogram, MountLogger, MountSpan, MountTelemetry, Mounted } from "./mount.js";

// The clock of each browser and of Node.js. This package builds with no DOM types.
declare const performance: { now(): number };

/** The color scheme of a page. */
export type MountTheme = "light" | "dark";

/** The step of a component that failed. */
export type MountPhase = "mount" | "update" | "destroy";

/** A step of a component that failed, and the value that it threw. */
export interface MountFailure {
  /** The step. */
  readonly phase: MountPhase;
  /** The value that the component threw. */
  readonly error: unknown;
}

/** The facts that a component shows. */
export interface MountFacts<Props, Rows> {
  readonly props: Props | null | undefined;
  readonly rows: Rows | null | undefined;
  readonly theme: MountTheme;
}

/** The part of an element that the host uses. */
export interface HostElement {
  /** This function removes each child of the element. */
  replaceChildren(): void;
}

/** The options of a host. */
export interface HostOptions {
  /** The name of the component in the telemetry. */
  readonly name: string;
  /** This function gets each event of the component while the component lives. */
  readonly emit: (event: string, payload?: unknown) => void;
  readonly logger?: MountLogger | undefined;
  readonly telemetry?: MountTelemetry | undefined;
}

/** A component in an element, with its last facts. Each function gives the steps that failed, and it does not throw. */
export interface MountHost<Props, Rows> {
  /**
   * This function shows the facts. The first facts start the component. New props or new rows give one `update`. A new
   * theme starts the component again, because the contract gives the theme at the mount only. The same facts do nothing.
   */
  show(facts: MountFacts<Props, Rows>): readonly MountFailure[];
  /** This function ends the component and empties the element. */
  close(): readonly MountFailure[];
}

/** The attribute with the name of the component. */
export const ATTR_COMPONENT = "splay.component.name";
/** The attribute with the step of the component: `mount`, `update` or `destroy`. */
export const ATTR_PHASE = "splay.component.phase";
/** The attribute with the name of the error, from the semantic conventions of OpenTelemetry. */
export const ATTR_ERROR_TYPE = "error.type";
/** The histogram of the duration of each step, in seconds. Its count gives the rate, and `error.type` gives the errors. */
export const STEP_DURATION = "splay.component.duration";

/** The status code of an error in OpenTelemetry. */
const STATUS_ERROR = 2;

const errorType = (error: unknown): string => (error instanceof Error ? error.name : typeof error);
const wordsOfError = (error: unknown): string => (error instanceof Error ? error.message : typeof error === "string" ? error : `a value of the type ${typeof error}`);

/** This function tells if the result of a mount has the two functions of the contract. JavaScript modules have no type check. */
function isMounted(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const parts = value as Partial<Record<"update" | "destroy", unknown>>;
  return typeof parts.update === "function" && typeof parts.destroy === "function";
}

/** This function makes the host of a component in an element. The component starts at the first `show`. */
export function hostMount<Props, Rows, El extends HostElement>(el: El, mount: Mount<Props, Rows, El>, options: HostOptions): MountHost<Props, Rows> {
  const { name, emit, logger, telemetry } = options;
  const duration: MountHistogram | undefined = telemetry?.meter?.createHistogram(STEP_DURATION, {
    unit: "s",
    description: "The duration of each step of a component.",
    advice: { explicitBucketBoundaries: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1] },
  });
  let component: Mounted<Props, Rows> | undefined;
  let shown: MountFacts<Props, Rows> | undefined;
  // The last start. The events of a component that ended do not go to the page.
  let turn = { live: false };

  /** This function does one step with its span, its duration and its warning. A step that throws goes into `failures`. */
  const step = (phase: MountPhase, failures: MountFailure[], work: () => void): void => {
    const attributes: MountAttributes = { [ATTR_COMPONENT]: name, [ATTR_PHASE]: phase };
    const span: MountSpan | undefined = telemetry?.tracer?.startSpan(`splay.component ${phase}`, { attributes });
    const start = performance.now();
    let failed: MountAttributes = {};
    try {
      work();
    } catch (error) {
      failures.push({ phase, error });
      const type = errorType(error);
      const words = wordsOfError(error);
      failed = { [ATTR_ERROR_TYPE]: type };
      span?.setAttributes(failed);
      span?.recordException(error instanceof Error ? error : words);
      span?.setStatus({ code: STATUS_ERROR, message: words });
      logger?.warn(`The ${phase} of the component ${name} failed: ${words}`, { [ATTR_COMPONENT]: name, [ATTR_PHASE]: phase, [ATTR_ERROR_TYPE]: type });
    }
    duration?.record((performance.now() - start) / 1000, { ...attributes, ...failed });
    span?.end();
  };

  const stop = (failures: MountFailure[]): void => {
    const last = component;
    component = undefined;
    turn.live = false;
    if (last !== undefined) step("destroy", failures, () => last.destroy());
    el.replaceChildren();
  };

  const start = ({ props, rows, theme }: MountFacts<Props, Rows>, failures: MountFailure[]): void => {
    const now = { live: true };
    turn = now;
    step("mount", failures, () => {
      const made = mount(el, {
        props,
        rows,
        theme,
        logger,
        telemetry,
        emit: (event, payload) => {
          if (now.live) emit(event, payload);
        },
      });
      if (!isMounted(made)) throw new TypeError("the mount gave no function update or no function destroy");
      component = made;
    });
  };

  return {
    show(facts) {
      const failures: MountFailure[] = [];
      const last = shown;
      if (last !== undefined && last.props === facts.props && last.rows === facts.rows && last.theme === facts.theme) return failures;
      shown = facts;
      const live = component;
      if (live !== undefined && last?.theme === facts.theme) step("update", failures, () => live.update(facts.rows, facts.props));
      else {
        stop(failures);
        start(facts, failures);
      }
      // A component that failed can show wrong data, so it goes. The next new facts start it again.
      if (failures.some(({ phase }) => phase !== "destroy")) stop(failures);
      return failures;
    },
    close() {
      const failures: MountFailure[] = [];
      shown = undefined;
      stop(failures);
      return failures;
    },
  };
}
