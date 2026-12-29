/**
 * The entry `/live`: a component follows an operation of a source with a small config, and it gets each change with no
 * code of its own. The config is data, so a page document can store it. The host gives one function that subscribes.
 *
 * - `checkLivePart` checks a config, and `LIVE_PART_SCHEMA` is its JSON Schema.
 * - `liveSources` shares the subscriptions of a page and gives each part its state.
 * - `mountLive` puts a component of the mount contract into an element and gives it each value.
 *
 * This entry starts no request and no timer. It does not need the DOM types. The entry `/bind-live` is different: it is
 * the source kind for the rows of a table in a binding of the entry `/bind`.
 */

import type { Result } from "@mark1russell7/optional";
import type { Fields } from "@mark1russell7/optional/read";
import { checkLivePart, type LivePartConfig, type LiveStandIn } from "./live-config.js";
import { isEmptyAnswer, type LiveSources, type LiveState } from "./live-state.js";
import { hostMount, type HostElement, type MountFailure, type MountTheme } from "./mount-host.js";
import type { Mount, MountLogger, MountTelemetry } from "./mount.js";

export { LIVE_PART_SCHEMA, checkLivePart, type LiveInput, type LivePartConfig, type LiveStandIn } from "./live-config.js";
export {
  ATTR_LIVE_EVENT,
  ATTR_LIVE_OPERATION,
  ATTR_LIVE_SOURCE,
  LIVE_EVENTS,
  LIVE_SPAN,
  LIVE_WAIT,
  isEmptyAnswer,
  joinLive,
  liveSources,
  stepLive,
  type LiveError,
  type LiveEvent,
  type LiveFollow,
  type LiveFollowOptions,
  type LiveListener,
  type LiveSources,
  type LiveSourcesOptions,
  type LiveState,
  type LiveSubscribe,
} from "./live-state.js";
export type { MountFailure, MountPhase, MountTheme } from "./mount-host.js";

/** The attribute of the element with the status of the part. A style of the page can mark a `stale` part with it. */
export const LIVE_ATTRIBUTE = "data-live";

/** The part of an element that `mountLive` uses. An `HTMLElement` fits this type. */
export interface LiveElement extends HostElement {
  /** This function replaces each child of the element with texts. */
  replaceChildren(...texts: string[]): void;
  /** This function sets an attribute. */
  setAttribute(name: string, value: string): void;
  /** This function removes an attribute. */
  removeAttribute(name: string): void;
}

/** The facts that a page can change while the part lives. */
export interface LiveFacts<Props> {
  /** The values of the page that the input can refer to. */
  readonly values?: Fields | undefined;
  /** The props of the component. */
  readonly props?: Props | null | undefined;
  /** The color scheme of the page. The default is `light`. */
  readonly theme?: MountTheme | undefined;
}

/** The options of `mountLive`. */
export interface LiveMountOptions<Props, Rows> extends LiveFacts<Props> {
  /** The sources of the page. Parts with the same `sources` share their subscriptions. */
  readonly sources: LiveSources;
  /** The name of the component in the telemetry, for example the id of its record. */
  readonly name: string;
  /**
   * This function changes the value at the path into the rows of the component, or refuses it. Give it a check, for example
   * `checkShape` or `bindRows`: with none, the component gets the value as it is.
   */
  readonly read?: ((value: unknown) => Result<Rows, unknown>) | undefined;
  /** This function gets each event of the component. */
  readonly emit?: ((event: string, payload?: unknown) => void) | undefined;
  /** This function gets each state after the element shows it, for example for the error view of the page. */
  readonly onState?: ((state: LiveState) => void) | undefined;
  /** This function gets each step of the component that failed. The element is then empty until the next value. */
  readonly onFailure?: ((failure: MountFailure) => void) | undefined;
  /** The logger of the warnings of the component. */
  readonly logger?: MountLogger | undefined;
  /** The tracer and the meter of the page, for the steps of the component. */
  readonly telemetry?: MountTelemetry | undefined;
}

/** A live part in an element. */
export interface LiveMounted<Props> {
  /** The state of the part. */
  readonly state: LiveState;
  /** This function takes new facts of the page. A field that is absent keeps its last value. */
  update(facts: LiveFacts<Props>): void;
  /** This function ends the follow and the component, and empties the element. A second call does nothing. */
  destroy(): void;
}

/** This function gives the stand-in of a state, or `undefined` when the component shows its value. */
function standInOf(config: Partial<LivePartConfig>, state: LiveState): LiveStandIn | undefined {
  if (state.status === "idle" || state.status === "loading") return config.loading ?? { text: "" };
  if (state.status === "failed") return config.failed ?? { text: "" };
  return isEmptyAnswer(state.value) ? config.empty : undefined;
}

/**
 * This function puts a component into an element and gives it each value of a live part.
 *
 * - The element is the element of the component. The function shows a stand-in in the same element.
 * - A `stale` part keeps its component. The attribute `data-live` of the element holds the status.
 * - A bad config gives the state `failed` and an empty element. `onState` gets the error with its path.
 * - After `destroy`, the component is gone and the follow has no listener.
 */
export function mountLive<Props, Rows, El extends LiveElement>(el: El, mount: Mount<Props, Rows, El>, config: LivePartConfig, options: LiveMountOptions<Props, Rows>): LiveMounted<Props> {
  const { sources, name, values, read, emit = () => {}, onState, onFailure, logger, telemetry } = options;
  const host = hostMount<Props, Rows, El>(el, mount, { name, emit, logger, telemetry });
  const checked = checkLivePart(config);
  const views: Partial<LivePartConfig> = checked.tag === "ok" ? checked.value : {};
  let { props, theme = "light" } = options;
  let state: LiveState = { status: "idle" };
  /** The text in the element. With `undefined`, the element has the component. */
  let text: string | undefined;
  let ended = false;
  let drawing = false;
  let due = false;

  const close = (): void => {
    for (const failure of host.close()) onFailure?.(failure);
  };

  const drawOnce = (): void => {
    el.setAttribute(LIVE_ATTRIBUTE, state.status);
    const standIn = standInOf(views, state);
    if (standIn !== undefined && "text" in standIn) {
      if (text === standIn.text) return;
      close();
      text = standIn.text;
      el.replaceChildren(...(text === "" ? [] : [text]));
      return;
    }
    text = undefined;
    // The config and the function `read` of the host say that the value has the type of the rows.
    const rows = (standIn === undefined ? ("value" in state ? state.value : undefined) : standIn.rows) as Rows | null | undefined;
    for (const failure of host.show({ props, rows, theme })) onFailure?.(failure);
  };

  const clear = (): void => {
    close();
    el.removeAttribute(LIVE_ATTRIBUTE);
  };

  /** This function draws the last facts. A component that changes the page while it draws gives one more draw after it. */
  const draw = (): void => {
    due = true;
    if (drawing) return;
    drawing = true;
    try {
      while (due && !ended) {
        due = false;
        drawOnce();
      }
    } finally {
      drawing = false;
      if (ended) clear();
    }
  };

  const part = sources.follow(config, {
    values,
    read,
    onState(now) {
      state = now;
      draw();
      onState?.(now);
    },
  });

  return {
    get state() {
      return part.state;
    },
    update(facts) {
      if (ended) return;
      if ("props" in facts) props = facts.props;
      theme = facts.theme ?? theme;
      if (facts.values !== undefined) part.values(facts.values);
      draw();
    },
    destroy() {
      if (ended) return;
      ended = true;
      part.end();
      if (!drawing) clear();
    },
  };
}
