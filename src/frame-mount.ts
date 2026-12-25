/**
 * The component `frame.document`: a finished page of the host in a sandboxed frame, with its title and its facts as text.
 *
 * - The frame loads the address of the prop `src`. The host serves that page with the probe of `withProbe`. A page with no probe keeps the least height.
 * - A person who does not see the frame reads the title, the facts and the words about the page. Each control is a link or a frame that a keyboard reaches.
 * - New facts with the same address keep the frame, so the reader keeps the place in the page.
 * - Wrong props give a warning and a short note. The mount does not throw. The page gives the style of the classes `k-doc`.
 */

import { FRAME_MESSAGES, readFrameMessage } from "./frame-document.js";
import { FRAME_SANDBOX } from "./frame-sandbox.js";
import { append, COMPONENT_ATTRIBUTE, h } from "./kit-dom.js";
import type { Mount } from "./mount.js";

/** The least and the most height of the frame in pixels, when the props give none. */
export const DOCUMENT_HEIGHT_MIN = 240;
export const DOCUMENT_HEIGHT_MAX = 20_000;

/** The id of the component in a catalog. */
export const DOCUMENT_ID = "frame.document";

/** The form of an address: a path of the site, or an https address. It has no space, no backslash and no fragment. */
export const DOCUMENT_ADDRESS = "^(?:/(?!/)|https://[^/])[^\\s\\\\<>\"#]*$";

/** A fact of a document, for example its day or its owner. */
export interface DocumentFact {
  readonly name: string;
  readonly value: string;
}

/** The props of the component. */
export interface DocumentProps {
  readonly title: string;
  /** The address of the page. With none, the block shows only its words. */
  readonly src?: string | undefined;
  /** The fragment to open the page at, with no `#`. */
  readonly hash?: string | undefined;
  readonly facts?: readonly DocumentFact[] | undefined;
  /** What the document is about. */
  readonly about?: string | undefined;
  /** A line below the frame. */
  readonly note?: string | undefined;
  /** A link below the frame, for example to the page with its own address. */
  readonly link?: { readonly href: string; readonly label: string } | undefined;
  readonly minHeight?: number | undefined;
  readonly maxHeight?: number | undefined;
}

const ADDRESS = new RegExp(DOCUMENT_ADDRESS);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isAddress = (value: unknown): value is string => typeof value === "string" && ADDRESS.test(value);

/**
 * This function names the first prop that is not safe to draw, or gives `undefined`. A host checks the props with the schema of the record.
 * This check is for a host that does not: an address goes into a frame and a link, so a `javascript:` address does not pass.
 */
export function documentProblem(props: DocumentProps | null | undefined): string | undefined {
  if (typeof props !== "object" || props === null) return "The props are not an object.";
  if (!isText(props.title)) return "The prop title is not a text.";
  if (props.src !== undefined && !isAddress(props.src)) return "The prop src is not a path of the site or an https address.";
  if (props.link !== undefined && !(isAddress(props.link?.href) && isText(props.link.label))) return "The prop link has no safe address or no label.";
  if (props.facts !== undefined && !(Array.isArray(props.facts) && props.facts.every((fact: Partial<DocumentFact> | null) => isText(fact?.name) && isText(fact?.value)))) return "The prop facts is not a list of names and values.";
  return undefined;
}

/** This function gives the words of the component, for a search and for a reader with no frame. */
export const documentWords = (props: DocumentProps | null | undefined): readonly string[] =>
  props === null || props === undefined ? [] : [props.title, ...(props.facts ?? []).map(({ name, value }) => `${name}: ${value}`), props.about, props.note].filter(isText);

const addressOf = ({ src = "", hash = "" }: DocumentProps): string => (hash === "" ? src : `${src}#${encodeURI(hash.toWellFormed())}`);

/** This function mounts the component. The event `height` has the height of the frame, and the event `hash` has the fragment of its page. */
export const documentMount: Mount<DocumentProps, unknown, HTMLElement> = (el, { props: first, emit, theme, logger }) => {
  const head = h("header", { class: "k-doc-head" });
  const stage = h("div", { class: "k-doc-stage" });
  const foot = h("div", { class: "k-doc-foot" });
  const root = h("section", { class: "k-doc", [COMPONENT_ATTRIBUTE]: DOCUMENT_ID }, head, stage, foot);
  let props: DocumentProps | undefined;
  let frame: HTMLIFrameElement | undefined;
  let address = "", height = 0, hash = "";

  const setHeight = (asked: number): void => {
    const { minHeight = DOCUMENT_HEIGHT_MIN, maxHeight = DOCUMENT_HEIGHT_MAX } = props ?? {};
    const next = Math.min(maxHeight, Math.max(minHeight, asked));
    if (frame === undefined || next === height) return;
    height = next;
    frame.style.height = `${height}px`;
    emit("height", { height });
  };
  const onMessage = (event: MessageEvent): void => {
    if (frame === undefined || frame.contentWindow === null || event.source !== frame.contentWindow) return;
    const message = readFrameMessage(event.data);
    if (message?.type === "height") setHeight(message.height + 2);
    else if (message?.type === "hash" && message.hash !== hash) {
      ({ hash } = message);
      emit("hash", { hash });
    }
  };
  const load = (next: DocumentProps): void => {
    address = addressOf(next);
    hash = next.hash ?? "";
    height = 0;
    const made = h("iframe", { class: "k-doc-frame", sandbox: FRAME_SANDBOX, referrerpolicy: "no-referrer", loading: "lazy", src: address, style: { width: "100%" } }) as HTMLIFrameElement;
    made.addEventListener("load", () => made.contentWindow?.postMessage({ type: FRAME_MESSAGES.theme, theme }, "*"));
    frame = made;
    stage.replaceChildren(made);
    setHeight(0);
  };
  const show = (next: DocumentProps | null | undefined): void => {
    const problem = documentProblem(next);
    head.replaceChildren();
    foot.replaceChildren();
    if (problem !== undefined) logger?.warn(problem, { "splay.component.name": DOCUMENT_ID });
    if (problem !== undefined || next?.src === undefined) {
      frame = undefined;
      stage.replaceChildren();
    }
    if (problem !== undefined || next === null || next === undefined) {
      props = undefined;
      append(foot, [h("p", { class: "k-doc-note", role: "status" }, "This document cannot be shown. Its block has a wrong prop.")]);
      return;
    }
    props = next;
    const { title, facts = [], about, note, link } = next;
    append(head, [
      h("h2", { class: "k-doc-title" }, title),
      facts.length > 0 && h("dl", { class: "k-doc-facts" }, facts.map(({ name, value }) => h("div", null, h("dt", null, name), h("dd", null, value)))),
      isText(about) && h("p", { class: "k-doc-about" }, about),
    ]);
    append(foot, [isText(note) && h("p", { class: "k-doc-note" }, note), link !== undefined && h("a", { class: "k-doc-link", href: link.href }, link.label)]);
    if (next.src === undefined) return;
    if (frame === undefined || address !== addressOf(next)) load(next);
    else setHeight(height);
    frame?.setAttribute("title", title);
  };

  const view = el.ownerDocument.defaultView;
  view?.addEventListener("message", onMessage);
  el.replaceChildren(root);
  show(first);
  return {
    update: (_rows, next) => show(next),
    destroy() {
      view?.removeEventListener("message", onMessage);
      frame = undefined;
      el.replaceChildren();
    },
  };
};
