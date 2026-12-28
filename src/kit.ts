/**
 * The controls of a page kit, with no framework: the element builder, the toggle, the choice and the drag with one pointer.
 * It also has the clock of a part that moves on its own, and the telemetry of a component that draws again.
 * `KIT_COMPONENTS` has a component record for each control, and the mounts of the records draw a control from its props.
 *
 * The entry has no dependency. It needs the DOM of a browser when a function runs, and not when a module imports it. So
 * a server reads the records in Node.js. Its types need the DOM types of TypeScript.
 */

export * from "./kit-dom.js";
export * from "./kit-toggle.js";
export * from "./kit-choice.js";
export * from "./kit-drag.js";
export * from "./kit-clock.js";
export * from "./kit-render.js";
export * from "./kit-mounts.js";
export { KIT_COMPONENTS } from "./kit-records.js";
