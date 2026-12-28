/**
 * Sandboxed frames for HTML that a page does not trust: a piece of HTML with the data of the page (`sandboxFrame`), and a
 * finished page of the host as a component (`documentMount`, with its record in `FRAME_COMPONENTS`). The rights and the content of a
 * frame are rules, as data (`FrameRules`).
 *
 * The entry has no dependency. It needs the DOM of a browser when a function starts, and not when a module imports it. So
 * a server makes the text of a frame and adds the probe to a page in Node.js. Its types need the DOM types of TypeScript.
 */

export * from "./frame-rules.js";
export * from "./frame-document.js";
export * from "./frame-sandbox.js";
export * from "./frame-mount.js";
export { FRAME_COMPONENTS } from "./frame-records.js";
