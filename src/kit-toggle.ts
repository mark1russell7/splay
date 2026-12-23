/**
 * The toggle of the kit: one row with a label and a switch. The switch itself shows on or off, so the page writes no sentence
 * that repeats the state.
 *
 * - The switch is a button with the role `switch` and `aria-checked`, so a keyboard and a screen reader use it as a switch.
 * - A press calls `onChange` with the asked state. The page acts (for example it asks the browser for a permission), and then
 *   sets the true state with `setToggle`. While a promise of `onChange` runs, the row has `data-pending`.
 * - When that promise fails, the switch goes back to its state before the press, and `onError` gets the error.
 * - The style reads the tokens `--ink`, `--line`, `--panel`, `--ok` and `--accent` of the page, and it has a color for a page with none.
 *   `toggle` adds the style to the document one time.
 *
 * The top level of this module uses no API of a browser.
 */
import { h, mounted } from "./kit-dom.js";

/** The options of a toggle row. */
export interface ToggleOptions {
  /** The words of the row, for example `Notifications`. They are the name of the switch too. */
  readonly label: string;
  /** The state of the switch. */
  readonly on: boolean;
  /** This function gets the asked state after a press. A promise keeps the row pending until it ends. */
  readonly onChange?: ((on: boolean) => void | Promise<void>) | undefined;
  /** This function gets the error of a promise of `onChange` that failed. Without it, the error goes to the page as an unhandled rejection. */
  readonly onError?: ((error: unknown) => void) | undefined;
  /** True turns the switch off for presses: for example a browser with no notifications. */
  readonly disabled?: boolean | undefined;
  /** The id of the row. Without it, the label of the row gets an id of its own. */
  readonly id?: string | undefined;
  /** A tip on the switch, for a reason that the switch cannot change. */
  readonly title?: string | undefined;
}

/** The CSS of the toggle. Each class starts with "k-toggle", so the CSS of a page does not meet it by chance. */
export const TOGGLE_STYLE: string = [
  ".k-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px}",
  ".k-toggle-label{font-size:15px;color:var(--ink,inherit)}",
  ".k-toggle{position:relative;flex:none;width:51px;height:31px;padding:0;border:0;border-radius:999px;background:var(--line,#8a8f98);cursor:pointer;transition:background .2s}",
  ".k-toggle::after{content:'';position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:var(--panel,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}",
  ".k-toggle[aria-checked='true']{background:var(--ok,#2f9e5b)}",
  ".k-toggle[aria-checked='true']::after{transform:translateX(20px)}",
  ".k-toggle:focus-visible{outline:2px solid var(--accent,#2563eb);outline-offset:2px}",
  ".k-toggle:disabled{opacity:.45;cursor:not-allowed}",
  ".k-toggle-row[data-pending] .k-toggle{opacity:.7}",
  "@media (prefers-reduced-motion:reduce){.k-toggle,.k-toggle::after{transition:none}}",
].join("\n");

/** The count of the rows with no id. Each one gives its label a different id, because the switch gets its name by that id. */
let unnamed = 0;

const STYLED = new WeakSet<Document>();

/** This function adds the style of the toggle to a document one time. */
export function addToggleStyle(doc: Document = document): void {
  if (STYLED.has(doc)) return;
  doc.head.append(h("style", { "data-k-toggle": "" }, TOGGLE_STYLE));
  STYLED.add(doc);
}

/** This function gives the switch of a toggle row. */
function switchOf(row: Element): HTMLButtonElement | null {
  return row.querySelector<HTMLButtonElement>("button.k-toggle");
}

/** This function sets the state of a toggle row: on or off, and if a press can change it. */
export function setToggle(row: Element, on: boolean, disabled?: boolean): void {
  const button = switchOf(row);
  if (!button) return;
  button.setAttribute("aria-checked", on ? "true" : "false");
  if (disabled !== undefined) button.disabled = disabled;
}

/** This function tells the state of a toggle row. */
export function toggleOn(row: Element): boolean {
  return switchOf(row)?.getAttribute("aria-checked") === "true";
}

/** This function gives a toggle row: the label on the left and the switch on the right. */
export function toggle(options: ToggleOptions): HTMLElement {
  addToggleStyle();
  const labelId = `${options.id ?? `k-toggle-${++unnamed}`}-label`;
  const button = h("button", {
    type: "button", class: "k-toggle", role: "switch", "aria-checked": options.on ? "true" : "false", "aria-labelledby": labelId,
    disabled: options.disabled === true, title: options.title,
  }) as HTMLButtonElement;
  const row = h("div", { class: "k-toggle-row", id: options.id }, h("span", { class: "k-toggle-label", id: labelId }, options.label), button);
  // A press shows the asked state at once. The page sets the true state with setToggle when its act gives another state.
  button.addEventListener("click", () => {
    if (row.hasAttribute("data-pending") || button.disabled) return;
    const asked = !toggleOn(row);
    setToggle(row, asked);
    const done = options.onChange?.(asked);
    if (done === undefined || typeof done.then !== "function") return;
    row.setAttribute("data-pending", "");
    void done.then(
      () => row.removeAttribute("data-pending"),
      (error: unknown) => {
        row.removeAttribute("data-pending");
        setToggle(row, !asked);
        if (options.onError === undefined) throw error;
        options.onError(error);
      },
    );
  });
  return mounted("kit.toggle", row);
}
