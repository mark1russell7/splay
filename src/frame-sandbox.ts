/**
 * A piece of HTML in a sandboxed frame of a page, for HTML that the page does not trust.
 *
 * - The frame has an opaque origin: its sandbox has no `allow-same-origin`. Its scripts cannot read the page, its storage or its cookies.
 * - Its height follows its content, from `minHeight` to `maxHeight`. It gets the theme of the page and each change of the theme.
 * - It gets the data of the page, and it sends requests that the page answers. `frameDocument` tells the API in the frame.
 * - The page has one listener for all its frames. The listener ends with the last frame.
 */

import { frameDocument, FRAME_MESSAGES, FRAME_REFUSED, readFrameMessage, screenUnits, type FrameDocumentOptions } from "./frame-document.js";
import { frameSandbox } from "./frame-rules.js";
import { watchTheme } from "./kit-dom.js";
import { errorTypeOf, errorWordsOf, quietly, STATUS_ERROR } from "./kit-quiet.js";
import type { MountAttributes, MountHistogram, MountLogger, MountTelemetry } from "./mount.js";

/** The rights of a frame with the rules `FRAME_RULES`, as the attribute `sandbox`. There is no `allow-same-origin`. */
export const FRAME_SANDBOX = "allow-scripts allow-forms allow-popups";

/** The least height of a frame in pixels, when the page gives none. */
export const FRAME_HEIGHT_MIN = 60;
/** The most height of a frame in pixels, when the page gives none. */
export const FRAME_HEIGHT_MAX = 4000;
/** The most height of a frame with the option `full`. It is only a stop for a page that adds content without end. */
export const FRAME_FULL_MAX = 100_000;

/** The histogram of the time from the start of a frame to its message `ready`, in seconds. */
export const FRAME_START = "splay.frame.start.duration";
/** The histogram of the time of each answer, in seconds. Its count gives the rate, and `error.type` gives the errors. */
export const FRAME_ASK = "splay.frame.ask.duration";
/**
 * The counter of the faults of a frame. The attribute `splay.frame.fault` is `script` for an error that no code of the frame caught,
 * and `load` for a load that the policy of the frame refused.
 */
export const FRAME_FAULTS = "splay.frame.faults";

/** The options of a frame. */
export interface SandboxFrameOptions extends FrameDocumentOptions {
  /** The title of the frame, for a screen reader. */
  readonly title: string;
  readonly className?: string | undefined;
  /** The first data of the frame. */
  readonly data?: unknown;
  /**
   * The answer of the page to `ask(name, payload)` of the frame. With none, each request fails.
   * The words of an error go into the frame, so throw only words that the HTML can read.
   */
  readonly answer?: ((name: string, payload: unknown) => unknown) | undefined;
  /** The least height in pixels. The default is `FRAME_HEIGHT_MIN`. */
  readonly minHeight?: number | undefined;
  /** The most height in pixels. The default is `FRAME_HEIGHT_MAX`, or `FRAME_FULL_MAX` with `full`. */
  readonly maxHeight?: number | undefined;
  /** The logger of the faults. */
  readonly logger?: MountLogger | undefined;
  /** The tracer and the meter of the page. With none, a frame records nothing. */
  readonly telemetry?: MountTelemetry | undefined;
}

/** A frame and its functions. */
export interface SandboxFrame {
  /** The element. Put it into the page. */
  readonly frame: HTMLIFrameElement;
  /** This function gives new data to the frame. The frame gets it at once, or when its script starts. */
  setData(data: unknown): void;
  /** This function ends the frame and takes it out of the page. A frame that leaves the page in a different way ends at the next message of a frame. */
  close(): void;
}

/** The state of one frame of the page. */
interface FrameState {
  readonly options: SandboxFrameOptions;
  readonly from: number;
  readonly asks: MountHistogram | undefined;
  ready: boolean;
  /** The data of the page, when it gave some. */
  data: { readonly value: unknown } | undefined;
  /** The last width of the frame, in pixels. */
  width: number;
}

const M = FRAME_MESSAGES;
const frames = new Map<HTMLIFrameElement, FrameState>();
/** The one watch of the page. It lives while the page has a frame. */
let watch: { readonly widths: ResizeObserver; stop(): void } | undefined;

/** This function gives the theme that the page chose, or an empty text for the theme of the system. */
const pageTheme = (): string => document.documentElement.dataset["theme"] ?? "";

/** This function sends a message to a frame. A value that the browser cannot copy throws. */
const send = (frame: HTMLIFrameElement, message: Readonly<Record<string, unknown>>): void => frame.contentWindow?.postMessage(message, "*");

/** This function sends the data. Data that the browser cannot copy gives a warning, and the frame keeps its last data. */
function sendData(frame: HTMLIFrameElement, { data, options }: FrameState): void {
  if (data === undefined) return;
  try {
    send(frame, { type: M.data, data: data.value });
  } catch (error) {
    options.logger?.warn("The data of a frame cannot be sent.", { "error.type": errorTypeOf(error) });
  }
}

function forget(frame: HTMLIFrameElement): void {
  frames.delete(frame);
  watch?.widths.unobserve(frame);
  if (frames.size > 0) return;
  watch?.stop();
  watch = undefined;
}

/** This function answers a request of a frame, with a span and its duration. */
async function answerAsk(frame: HTMLIFrameElement, { options, asks }: FrameState, n: number, name: string, payload: unknown): Promise<void> {
  const { answer, telemetry, logger } = options;
  const span = quietly(() => telemetry?.tracer?.startSpan("splay.frame ask"));
  const from = performance.now();
  let failed: MountAttributes = {};
  try {
    if (answer === undefined) throw new Error("This page takes no requests.");
    send(frame, { type: M.answer, n, ok: true, result: await answer(name, payload) });
  } catch (error) {
    // The name of the request comes from the HTML, so no signal has it.
    const type = errorTypeOf(error);
    failed = { "error.type": type };
    quietly(() => send(frame, { type: M.answer, n, ok: false, error: errorWordsOf(error) }));
    quietly(() => {
      span?.setAttributes(failed);
      span?.recordException(error instanceof Error ? error : errorWordsOf(error));
      span?.setStatus({ code: STATUS_ERROR, message: errorWordsOf(error) });
    });
    logger?.warn("A request of a frame failed.", { "error.type": type });
  }
  quietly(() => asks?.record((performance.now() - from) / 1000, failed));
  quietly(() => span?.end());
}

/** This function handles a message of a window. A message of a window that is no frame of this module does nothing. */
function onMessage(event: MessageEvent): void {
  let found: readonly [HTMLIFrameElement, FrameState] | undefined;
  for (const [frame, state] of frames) {
    // A frame that started and left the page does not come back: a frame that moves in the page loads again.
    if (state.ready && !frame.isConnected) forget(frame);
    else if (frame.contentWindow !== null && frame.contentWindow === event.source) found = [frame, state];
  }
  const message = found === undefined ? undefined : readFrameMessage(event.data);
  if (found === undefined || message === undefined) return;
  const [frame, state] = found;
  const { minHeight = FRAME_HEIGHT_MIN, full, maxHeight = full === true ? FRAME_FULL_MAX : FRAME_HEIGHT_MAX, logger, telemetry } = state.options;
  switch (message.type) {
    case "height":
      // Two pixels more than the content: a fraction of a pixel gives no scroll.
      frame.style.height = `${Math.min(maxHeight, Math.max(minHeight, message.height) + 2)}px`;
      return;
    case "ready":
      if (!state.ready) {
        quietly(() => telemetry?.meter?.createHistogram(FRAME_START, { unit: "s", description: "The time from the start of a frame to its first message." }).record((performance.now() - state.from) / 1000));
      }
      state.ready = true;
      send(frame, { type: M.theme, theme: pageTheme() });
      sendData(frame, state);
      return;
    case "ask":
      void answerAsk(frame, state, message.n, message.name, message.payload);
      return;
    case "fault": {
      const load = message.name === FRAME_REFUSED;
      quietly(() => telemetry?.meter?.createCounter(FRAME_FAULTS, { unit: "{fault}", description: "The errors that no code of a frame caught, and the loads that its policy refused." }).add(1, { "splay.frame.fault": load ? "load" : "script" }));
      logger?.warn(load ? message.message : `A script of a frame failed: ${message.message}`, { "error.type": message.name });
      return;
    }
    default:
  }
}

/** This function starts the watch of the page: the messages, the theme and the width of each frame. */
function startWatch(): NonNullable<typeof watch> {
  // A frame far from the screen gets no sign of a change of its width, so the page asks it to measure again.
  const widths = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      const frame = target as HTMLIFrameElement;
      const state = frames.get(frame);
      const width = Math.round(contentRect.width);
      if (state === undefined || width === state.width) continue;
      state.width = width;
      if (state.ready) send(frame, { type: M.measure });
    }
  });
  const stopTheme = watchTheme(document, () => {
    for (const frame of frames.keys()) send(frame, { type: M.theme, theme: pageTheme() });
  });
  window.addEventListener("message", onMessage);
  return {
    widths,
    stop() {
      widths.disconnect();
      stopTheme();
      window.removeEventListener("message", onMessage);
    },
  };
}

/** This function makes a sandboxed frame for a piece of HTML. Put `frame` into the page, then call `setData` when the data changes. */
export function sandboxFrame(html: string, options: SandboxFrameOptions): SandboxFrame {
  const page = frameDocument(options.full === true ? screenUnits(html, window.innerHeight) : html, options);
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", frameSandbox(options.rules));
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.title = options.title;
  if (options.className !== undefined) frame.className = options.className;
  const asks = quietly(() => options.telemetry?.meter?.createHistogram(FRAME_ASK, { unit: "s", description: "The time of the answer to a request of a frame." }));
  const state: FrameState = { options, from: performance.now(), asks, ready: false, data: options.data === undefined ? undefined : { value: options.data }, width: -1 };
  watch ??= startWatch();
  frames.set(frame, state);
  watch.widths.observe(frame);
  frame.srcdoc = page;
  return {
    frame,
    setData(data) {
      state.data = { value: data };
      if (state.ready) sendData(frame, state);
    },
    close() {
      forget(frame);
      frame.remove();
    },
  };
}
