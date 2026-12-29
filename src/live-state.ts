/**
 * The runtime of the live parts: a state machine, and the sources that parts share. The host gives one function,
 * `LiveSubscribe`. This module starts no request and no timer, and it does not know the transport.
 *
 * `stepLive` is the state machine of one subscription, and `joinLive` gives the state of a part while its input changes.
 * The two are pure. `liveSources` opens one subscription for all parts with the same source, operation and input, and
 * ends it when the last part leaves. This module is a part of the entry `/live`.
 */

import { err, type Result } from "@mark1russell7/optional";
import { fieldOf, isPlainObject, pathText, readPointer, type Fields, type Path } from "@mark1russell7/optional/read";
import { canonicalJson } from "@mark1russell7/rigor-generators";
import { checkLivePart, resolveLiveInput, type LivePartConfig } from "./live-config.js";
import type { MountAttributes, MountLogger, MountTelemetry } from "./mount.js";

// The clock of each browser and of Node.js. This package builds with no DOM types.
declare const performance: { now(): number };

/** The error of a live part. */
export interface LiveError {
  /** The place of the error: the config with its input, the source, or the function `read` of the host. */
  readonly stage: "config" | "source" | "read";
  /** The error in words. */
  readonly words: string;
  /** The value that the source, the config check or `read` gave. */
  readonly cause: unknown;
}

/**
 * The state of a live part.
 *
 * - `idle`: no subscription is open. `waits` names the value of the page that the input needs.
 * - `loading`: the subscription is open, and it has no answer yet.
 * - `live`: `value` is the last answer.
 * - `stale`: `value` is the last good value. With `error`, an error came after it. With no `error`, the input is new and
 *   its first answer did not come yet.
 * - `failed`: an error came, and there is no value.
 */
export type LiveState =
  | { readonly status: "idle"; readonly waits?: string }
  | { readonly status: "loading" }
  | { readonly status: "live"; readonly value: unknown }
  | { readonly status: "stale"; readonly value: unknown; readonly error?: LiveError }
  | { readonly status: "failed"; readonly error: LiveError };

/** An event of a subscription: its start, an answer, an error or its end. */
export type LiveEvent = { readonly type: "open" } | { readonly type: "value"; readonly value: unknown } | { readonly type: "error"; readonly error: LiveError } | { readonly type: "end" };

type Held = Extract<LiveState, { readonly value: unknown }>;
const IDLE: LiveState = { status: "idle" };
const hasValue = (state: LiveState): state is Held => state.status === "live" || state.status === "stale";

/**
 * This function gives the next state of a subscription. An error keeps the last good value and marks it `stale`. A
 * subscription that is `idle` did not start or did end, so an answer and an error do nothing.
 */
export function stepLive(state: LiveState, event: LiveEvent): LiveState {
  if (event.type === "end") return IDLE;
  if (event.type === "open") return state.status === "idle" ? { status: "loading" } : state;
  if (state.status === "idle") return state;
  if (event.type === "value") return { status: "live", value: event.value };
  return hasValue(state) ? { status: "stale", value: state.value, error: event.error } : { status: "failed", error: event.error };
}

/**
 * This function gives the state of a part with a new input: `shown` is the state of the old input, and `next` is the
 * state of the new one. The old value stays as `stale` until the new input has a value.
 */
export function joinLive(shown: LiveState, next: LiveState): LiveState {
  if (hasValue(next) || !hasValue(shown)) return next;
  return next.status === "failed" ? { status: "stale", value: shown.value, error: next.error } : { status: "stale", value: shown.value };
}

/**
 * This function tells if a value is empty: no value, `null`, a list with no item, or a record in which each field is a
 * list with no item. A record with no field is empty too.
 */
export function isEmptyAnswer(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.length === 0;
  return isPlainObject(value) && Object.values(value).every((item) => Array.isArray(item) && item.length === 0);
}

/** The two functions that a source calls. After the end of its subscription, a call does nothing. */
export interface LiveListener {
  /** This function takes a new full answer. Give a new value for each change, and do not change an old one. */
  value(answer: unknown): void;
  /** This function takes an error, for example a cut connection. The subscription stays open, so a later answer is good. */
  error(cause: unknown): void;
}

/**
 * The function of a host that follows an operation. It calls the listener with each answer, and it gives the function that
 * ends the subscription. It can call the listener before it returns. The host does each new try after a cut.
 */
export type LiveSubscribe = (source: string, operation: string, input: unknown, listener: LiveListener) => () => void;

/** The options of `liveSources`. */
export interface LiveSourcesOptions {
  /** The tracer and the meter of the page. With none, the sources record nothing. */
  readonly telemetry?: MountTelemetry | undefined;
  /** The logger of the warnings: one for each error of a source, a config or a `read`. */
  readonly logger?: MountLogger | undefined;
}

/** The options of one follow. */
export interface LiveFollowOptions {
  /** The values of the page that the input can refer to. */
  readonly values?: Fields | undefined;
  /**
   * This function changes the value at the path into the value of the part, or refuses it with an error, for example
   * `(value) => checkShape(shape, value)`. A refused value keeps the last good one. An empty value that it refuses is no
   * value, and no error.
   */
  readonly read?: ((value: unknown) => Result<unknown, unknown>) | undefined;
  /** This function gets the first state before `follow` returns, and then each new state. It gets nothing after `end`. */
  readonly onState: (state: LiveState) => void;
}

/** A part that follows a source. */
export interface LiveFollow {
  /** The state of the part. After `end`, it is `idle`. */
  readonly state: LiveState;
  /**
   * This function takes the new values of the page. A new input keeps the old value and the old subscription until the new
   * one has its first answer. The same input does nothing, but it tries again after a subscribe function that threw.
   */
  values(values: Fields): void;
  /** This function ends the follow. A second call does nothing. */
  end(): void;
}

/** The sources of a page. */
export interface LiveSources {
  /** The count of the open subscriptions. */
  readonly open: number;
  /** This function follows the operation of a config. A bad config gives the state `failed` and opens nothing. */
  follow(config: LivePartConfig, options: LiveFollowOptions): LiveFollow;
}

/** The span from the start of a subscription to its first answer, its first error or its end. */
export const LIVE_SPAN = "splay.live subscribe";
/** The histogram of the same time, in seconds. */
export const LIVE_WAIT = "splay.live.wait.duration";
/** The counter of the events. The count of `open` less the count of `end` is the open subscriptions. */
export const LIVE_EVENTS = "splay.live.events";
/** The attribute with the name of the source. */
export const ATTR_LIVE_SOURCE = "splay.live.source";
/** The attribute with the operation. */
export const ATTR_LIVE_OPERATION = "splay.live.operation";
/** The attribute with the event: `open`, `value`, `error`, `refused` or `end`. The input is in no attribute. */
export const ATTR_LIVE_EVENT = "splay.live.event";
const ATTR_ERROR_TYPE = "error.type";
const STATUS_ERROR = 2;

const typeOfError = (cause: unknown): string => (cause instanceof Error ? cause.name : typeof cause);

/** This function gives the words of a cause: an error, a text, or a record of a check with its path. */
function wordsOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "string") return cause;
  const path = fieldOf(cause, "path");
  return Array.isArray(path) ? `${pathText(path as Path)}: expected ${String(fieldOf(cause, "expected"))}, found ${String(fieldOf(cause, "found"))}` : `a value of the type ${typeof cause}`;
}

const errorOf = (stage: LiveError["stage"], cause: unknown): LiveError => ({ stage, words: wordsOf(cause), cause });

/** This function tells if two states have the same content, so a part gives no event for the second one. */
const sameState = (a: LiveState, b: LiveState): boolean =>
  a.status === b.status && (["waits", "value", "error"] as const).every((key) => Object.is(fieldOf(a, key), fieldOf(b, key)));

/** One subscription, and the parts that share it. `turn` counts its events. */
interface Channel {
  readonly key: string;
  readonly source: string;
  readonly operation: string;
  readonly input: unknown;
  readonly links: Set<Link>;
  live: boolean;
  turn: number;
  answer: { readonly turn: number; readonly value: unknown } | undefined;
  /** The last error, when it is newer than the last answer. */
  error: LiveError | undefined;
  /** This function closes the subscription of the host and its records. */
  close: () => void;
}

/** One part in a channel. A part has two links while its input changes. */
interface Link {
  readonly channel: Channel;
  state: LiveState;
  /** The last event of the channel that the state has. */
  seen: number;
  readonly changed: () => void;
}

/** This function makes the sources of a page from the subscribe function of the host. */
export function liveSources(subscribe: LiveSubscribe, options: LiveSourcesOptions = {}): LiveSources {
  const { telemetry, logger } = options;
  const events = telemetry?.meter?.createCounter(LIVE_EVENTS, { unit: "{event}", description: "The events of the live sources, by source, operation and event." });
  const waited = telemetry?.meter?.createHistogram(LIVE_WAIT, {
    unit: "s",
    description: "The time from the start of a subscription to its first answer, its first error or its end.",
    advice: { explicitBucketBoundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] },
  });
  const channels = new Map<string, Channel>();

  const attributesOf = ({ source, operation }: Pick<LivePartConfig, "source" | "operation">): MountAttributes => ({ [ATTR_LIVE_SOURCE]: source, [ATTR_LIVE_OPERATION]: operation });
  const warn = (part: Pick<LivePartConfig, "source" | "operation">, error: LiveError): void =>
    logger?.warn(`The live part ${part.operation} of the source ${part.source} failed: ${error.words}`, { ...(attributesOf(part) as Record<string, string>), [ATTR_ERROR_TYPE]: typeOfError(error.cause) });

  /** This function starts a function of the host. An error goes to the log and to the page as an unhandled rejection, so the other parts continue. */
  const apart = (part: Pick<LivePartConfig, "source" | "operation">, name: string, work: () => void): void => {
    try {
      work();
    } catch (error) {
      logger?.warn(`The function ${name} of the live part ${part.operation} threw: ${wordsOf(error)}`, { ...(attributesOf(part) as Record<string, string>), [ATTR_ERROR_TYPE]: typeOfError(error) });
      void Promise.reject(error);
    }
  };

  const channelOf = (key: string, { source, operation }: LivePartConfig): Channel => {
    const found = channels.get(key);
    if (found !== undefined) return found;
    // The input is a copy: a page that changes its own record does not change the input of an open subscription.
    const [, , input] = JSON.parse(key) as readonly unknown[];
    const made: Channel = { key, source, operation, input, links: new Set(), live: true, turn: 0, answer: undefined, error: undefined, close: () => {} };
    channels.set(key, made);
    return made;
  };

  /** This function gives the change to each part. A part that left in the middle of the call gets nothing. */
  const tell = (channel: Channel): void => {
    channel.turn += 1;
    for (const link of [...channel.links]) if (channel.links.has(link)) link.changed();
  };

  const open = (channel: Channel): void => {
    const attributes = attributesOf(channel);
    const count = (event: string, more: MountAttributes = {}): void => events?.add(1, { ...attributes, [ATTR_LIVE_EVENT]: event, ...more });
    const span = telemetry?.tracer?.startSpan(LIVE_SPAN, { attributes });
    const start = performance.now();
    let waits = true;
    const first = (event: string, more: MountAttributes = {}): void => {
      if (!waits) return;
      waits = false;
      span?.setAttributes({ [ATTR_LIVE_EVENT]: event, ...more });
      span?.end();
      waited?.record((performance.now() - start) / 1000, { ...attributes, [ATTR_LIVE_EVENT]: event, ...more });
    };
    let stop: (() => void) | undefined;
    channel.close = () => {
      if (!channel.live) return;
      channel.live = false;
      if (channels.get(channel.key) === channel) channels.delete(channel.key);
      first("end");
      count("end");
      if (stop !== undefined) apart(channel, "end", stop);
    };
    const listener: LiveListener = {
      value(value) {
        if (!channel.live) return;
        first("value");
        count("value");
        channel.answer = { turn: channel.turn + 1, value };
        channel.error = undefined;
        tell(channel);
      },
      error(cause) {
        if (!channel.live) return;
        const error = errorOf("source", cause);
        const type = { [ATTR_ERROR_TYPE]: typeOfError(cause) };
        if (waits) {
          span?.recordException(cause instanceof Error ? cause : error.words);
          span?.setStatus({ code: STATUS_ERROR, message: error.words });
        }
        first("error", type);
        count("error", type);
        warn(channel, error);
        channel.error = error;
        tell(channel);
      },
    };
    count("open");
    let made: unknown;
    try {
      made = subscribe(channel.source, channel.operation, channel.input, listener);
      if (typeof made !== "function") throw new TypeError("the subscribe function gave no function that ends the subscription");
    } catch (cause) {
      // There is no subscription. The parts keep the error, and the next part with this input tries again.
      listener.error(cause);
      channel.close();
      return;
    }
    const ends = made as () => void;
    // The last part can leave in the middle of the call, before the host gave the function.
    if (channel.live) stop = ends;
    else apart(channel, "end", ends);
  };

  const enter = (link: Link): void => {
    const { channel } = link;
    const isFirst = channel.links.size === 0;
    channel.links.add(link);
    link.state = stepLive(link.state, { type: "open" });
    if (isFirst) open(channel);
    else link.changed();
  };

  const leave = (link: Link | undefined): void => {
    if (link === undefined) return;
    link.state = stepLive(link.state, { type: "end" });
    if (link.channel.links.delete(link) && link.channel.links.size === 0) link.channel.close();
  };

  const follow = (definition: LivePartConfig, { values: atStart = {}, read, onState }: LiveFollowOptions): LiveFollow => {
    const checked = checkLivePart(definition);
    const named = checked.tag === "ok" ? checked.value : { source: "", operation: "" };
    let shown: Link | undefined;
    let next: Link | undefined;
    /** The state of a part with no link. */
    let rest: LiveState = IDLE;
    let state: LiveState | undefined;
    let ended = false;
    /** The part is in a call of `onState`. */
    let tells = false;

    const publish = (): void => {
      if (ended) return;
      const now = shown === undefined ? rest : next === undefined ? shown.state : joinLive(shown.state, next.state);
      if (state !== undefined && sameState(state, now)) return;
      state = now;
      const outer = tells;
      tells = true;
      apart(named, "onState", () => onState(now));
      tells = outer;
    };

    const refuse = (part: LivePartConfig, cause: unknown): LiveError => {
      const error = errorOf("read", cause);
      events?.add(1, { ...attributesOf(part), [ATTR_LIVE_EVENT]: "refused", [ATTR_ERROR_TYPE]: typeOfError(cause) });
      warn(part, error);
      return error;
    };

    /** This function gives the event of an answer: the value at the path, after the function `read` of the host. */
    const eventOf = (part: LivePartConfig, answer: unknown): LiveEvent => {
      const found = readPointer(answer, part.path ?? "");
      if (read === undefined) return { type: "value", value: found };
      let made: Result<unknown, unknown>;
      try {
        made = read(found);
      } catch (cause) {
        made = err(cause);
      }
      if (made.tag === "ok") return { type: "value", value: made.value };
      return isEmptyAnswer(found) ? { type: "value", value: undefined } : { type: "error", error: refuse(part, made.error) };
    };

    const linkTo = (part: LivePartConfig, channel: Channel): Link => {
      const link: Link = {
        channel,
        state: IDLE,
        seen: 0,
        // The part reads the last event of the channel, so an event in the middle of an older one is not lost or late.
        changed() {
          const { answer, error, turn } = channel;
          if (turn === link.seen) return;
          const isNew = answer !== undefined && answer.turn > link.seen;
          link.seen = turn;
          if (isNew) link.state = stepLive(link.state, eventOf(part, answer.value));
          if (error !== undefined) link.state = stepLive(link.state, { type: "error", error });
          if (link === next && hasValue(link.state)) {
            const old = shown;
            shown = link;
            next = undefined;
            leave(old);
          }
          publish();
        },
      };
      return link;
    };

    /** This function leaves each subscription, and gives the part a state with no link. */
    const pause = (now: LiveState): void => {
      const old = [shown, next];
      shown = next = undefined;
      rest = now;
      old.forEach(leave);
      publish();
    };

    const setValues = (values: Fields): void => {
      if (ended || checked.tag === "err") return;
      const part = checked.value;
      const input = resolveLiveInput(part.input, values);
      if (input.tag === "err") return pause({ status: "idle", waits: input.error });
      let key: string;
      try {
        key = canonicalJson([part.source, part.operation, input.value]);
      } catch (cause) {
        const error = errorOf("config", cause);
        warn(part, error);
        return pause({ status: "failed", error });
      }
      const at = next ?? shown;
      // A subscription that did not start has no source. New values try again, but not from `onState`: that has no end.
      if (at?.channel.key === key && (at.channel.live || tells)) return;
      let old = next;
      next = undefined;
      if (shown?.channel.key !== key || !shown.channel.live) {
        const link = linkTo(part, channelOf(key, part));
        if (shown !== undefined && hasValue(shown.state)) next = link;
        else {
          old = shown;
          shown = link;
        }
        // The old link leaves last. The end function of the host can end this part, and then it finds the new link too.
        enter(link);
      }
      leave(old);
      publish();
    };

    if (checked.tag === "err") {
      const error = errorOf("config", checked.error);
      logger?.warn(`The config of a live part is bad: ${error.words}`, { [ATTR_ERROR_TYPE]: typeOfError(error.cause) });
      pause({ status: "failed", error });
    } else setValues(atStart);

    return {
      get state() {
        return ended ? IDLE : (state ?? IDLE);
      },
      values: setValues,
      end() {
        if (ended) return;
        ended = true;
        pause(IDLE);
      },
    };
  };

  return {
    get open() {
      return channels.size;
    },
    follow,
  };
}
