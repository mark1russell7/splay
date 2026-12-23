/**
 * The choice of the kit as buttons in the flow of the page: the replacement of a dropdown.
 *
 * - Each option is one button with the role `radio`. A press makes the choice. The marked button shows the state.
 * - A choice with more options than `FOLD_AT` shows only its value. A press opens the options in the flow of the page, so the boxes after it move away.
 *   Nothing floats over the page. A choice closes the options, and so does Escape.
 * - The arrow keys, Home and End move between the options and make the choice, as in a group of radio buttons.
 * - Typed letters go to the next option that starts with them, as in a `select`. The digits stay with the page, which can have them as short keys.
 * - The box has the members of a `select` that a page uses: `value`, `disabled`, and the events `input` and `change` after a press. A set of `value` gives no event.
 *   `focus` goes to the marked option, or to the value of a folded choice, so a page that draws again can put the focus back.
 *   A long list has a search field over its options, and an option can have a `group` with a heading.
 *   With `name`, a hidden field puts the value into the form of the page. A reset of the form gives the first value back.
 * - `choiceNodes` makes a new box. `choiceIn` makes the choice in an element of the page, for example `<span id="order"></span>`.
 * - `suggestNodes` gives the words that a text field suggests, in place of a `datalist`. The text field still takes other words.
 * - `onAct` tells the page each open and each choice, for its telemetry. It gets no word of the choice.
 *
 * The buttons have the class `k-btn` of the page. The top level of this module uses no API of a browser.
 */
import { h, mounted } from "./kit-dom.js";

/** One choice: its value, and its words. */
export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  /** A tip on the node. */
  readonly hint?: string | undefined;
  /** The heading over the node. Put the options of one group next to each other. */
  readonly group?: string | undefined;
  /** True shows the node, but no press and no key can choose it. */
  readonly off?: boolean | undefined;
}

/** The options of a choice. */
export interface ChoiceOptions {
  /** The name of the choice for a screen reader, for example `Order`. A folded choice has the name and the value in its button. */
  readonly label: string;
  readonly options: readonly ChoiceOption[];
  /** The value at the start. Without it, or with a value that no option has, the first option is the value. */
  readonly value?: string | undefined;
  readonly id?: string | undefined;
  /** The name of the field in the form of the page. */
  readonly name?: string | undefined;
  /** True folds the nodes, and false shows them. Without it, a choice with more than `FOLD_AT` nodes folds. */
  readonly fold?: boolean | undefined;
  readonly onPick?: ((value: string) => void) | undefined;
  /** This function gets each act of a person, for the telemetry of the page. */
  readonly onAct?: ((act: ChoiceAct) => void) | undefined;
}

/** The box of a choice. It has the members of a `select` that the pages use. */
export interface ChoiceBox extends HTMLElement {
  value: string;
  disabled: boolean;
  /** This function gives new options. The value stays if an option has it. The same options again make no new node. */
  setOptions(options: readonly ChoiceOption[], value?: string): void;
}

/** The count of the nodes that a choice shows with no press. */
export const FOLD_AT = 6;

/** The count of the nodes that an open choice shows with no search field. */
export const FIND_AT = 24;

/** The CSS of the choice. Each class starts with "k-choice", so the CSS of a page does not meet it by chance. */
export const CHOICE_STYLE: string = [
  ".k-choice{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;max-width:100%}",
  ".k-choice-nodes{display:flex;flex-wrap:wrap;gap:6px;min-width:0;max-width:100%}",
  ".k-choice[hidden],.k-choice-face[hidden],.k-choice-nodes[hidden]{display:none}",
  ".k-choice .k-btn{min-height:44px;min-width:0;text-align:start;overflow-wrap:anywhere}",
  ".k-choice .k-btn[aria-checked='true']{background:var(--k-accent-soft,var(--accent-soft,#dbe6fb));border-color:var(--k-accent,var(--accent,#2563eb));color:var(--k-accent,var(--accent,#2563eb))}",
  ".k-choice-group,.k-choice-find{flex:1 0 100%;min-width:0}",
  ".k-choice-group{font-size:12px;color:var(--k-muted,var(--muted,#5f6672))}",
  ".k-choice .k-btn[hidden],.k-choice-group[hidden]{display:none}",
  ".k-choice-find{font:inherit;font-size:16px;min-height:44px;padding:0 10px;border:1px solid var(--k-line,var(--line,#c9cdd4));border-radius:8px;background:var(--k-surface,var(--bg,inherit));color:var(--k-fg,var(--ink,inherit));box-sizing:border-box}",
  // The open nodes take the row under the value, so the nodes have a box of their own.
  ".k-choice[data-open]{display:flex}",
  ".k-choice[data-open]>.k-choice-nodes{flex:1 0 100%;padding:10px;border:1px solid var(--k-line,var(--line,#c9cdd4));border-radius:12px}",
].join("\n");

const STYLED = new WeakSet<Document>();

/** This function adds the style of the choice to a document one time. */
export function addChoiceStyle(doc: Document = document): void {
  if (STYLED.has(doc)) return;
  doc.head.append(h("style", { "data-k-choice": "" }, CHOICE_STYLE));
  STYLED.add(doc);
}

/** What a person did on a choice: opened its options, or made a choice. */
export type ChoiceAct = "open" | "choose";

/** The node that each key moves to, from the place of the focus and the count of the nodes. */
const KEYS: Readonly<Record<string, (at: number, of: number) => number>> = {
  ArrowRight: (at, of) => (at + 1) % of,
  ArrowDown: (at, of) => (at + 1) % of,
  ArrowLeft: (at, of) => (at + of - 1) % of,
  ArrowUp: (at, of) => (at + of - 1) % of,
  Home: () => 0,
  End: (_at, of) => of - 1,
};

/** The time in ms after which a typed letter starts a new word. */
const WORD_MS = 700;

/** This function makes a choice in the element `host` of the page and gives the element back with the members of `ChoiceBox`. */
export function choiceIn(host: HTMLElement, options: ChoiceOptions): ChoiceBox {
  addChoiceStyle();
  let list = options.options, value = "", open = false, off = false;
  /** The form of the page that this choice listens to. */
  let listened: Element | null = null;
  const nodes = h("div", { class: "k-choice-nodes", role: "radiogroup", "aria-label": options.label });
  const words = h("span", null);
  const face = h("button", { type: "button", class: "k-btn k-choice-face", "aria-expanded": "false" }, words) as HTMLButtonElement;
  const field = options.name === undefined ? null : (h("input", { type: "hidden", name: options.name }) as HTMLInputElement);
  let buttons: HTMLButtonElement[] = [];
  /** The headings of the groups, each with its group. */
  let headings: (readonly [group: string, element: HTMLElement])[] = [];
  const find = h("input", { type: "search", class: "k-choice-find", "aria-label": `Find: ${options.label}`, placeholder: "Find" }) as HTMLInputElement;
  /** True shows the node: the search field is empty, or the words of the node have its text. */
  const fits = (one: ChoiceOption): boolean => `${one.group ?? ""} ${one.label}`.toLowerCase().includes(find.value.trim().toLowerCase());
  /** This function hides the nodes that the search does not find, and each heading with no node. */
  const sift = (): void => {
    list.forEach((one, at) => { (buttons[at] as HTMLButtonElement).hidden = !fits(one); });
    for (const [group, heading] of headings) heading.hidden = !list.some((one) => one.group === group && fits(one));
  };
  const folds = (): boolean => options.fold ?? list.length > FOLD_AT;
  const known = (wanted: string | undefined): string => (list.some((one) => one.value === wanted) ? (wanted as string) : ((list.find((one) => one.off !== true) ?? list[0])?.value ?? ""));

  /** This function shows the state in the buttons. It makes no node, so the focus stays. */
  const paint = (): void => {
    const label = list.find((one) => one.value === value)?.label ?? "";
    words.textContent = label;
    face.setAttribute("aria-label", `${options.label}: ${label}`);
    face.setAttribute("aria-expanded", String(open));
    face.hidden = !folds();
    nodes.hidden = folds() && !open;
    if (folds() && open) host.setAttribute("data-open", "");
    else host.removeAttribute("data-open");
    if (field) field.value = value;
    face.disabled = off;
    list.forEach((one, at) => {
      const button = buttons[at] as HTMLButtonElement;
      const on = one.value === value;
      button.setAttribute("aria-checked", String(on));
      button.tabIndex = on ? 0 : -1;
      button.disabled = off || one.off === true;
    });
  };
  const focus = (): void => ((folds() && !open ? face : buttons[list.findIndex((one) => one.value === value)]) ?? face).focus();
  /** This function opens or closes the nodes. The focus goes to the marked node, or back to the value. */
  const show = (on: boolean): void => {
    open = on;
    if (find.value !== "") {
      find.value = "";
      sift();
    }
    paint();
    focus();
  };
  /** This function makes a choice of the person. The same value again gives no event, as in a `select`. */
  const pick = (next: string, close: boolean): void => {
    const changed = next !== value;
    value = next;
    if (close && folds()) show(false);
    else paint();
    if (!changed) return;
    options.onAct?.("choose");
    options.onPick?.(value);
    // A `select` gives the two events in this order, and a form of the page can listen to one of them.
    host.dispatchEvent(new Event("input", { bubbles: true }));
    host.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const build = (): void => {
    buttons = list.map((one) => h("button", { type: "button", class: "k-btn", role: "radio", "aria-checked": "false", "data-value": one.value, title: one.hint, onclick: () => pick(one.value, true) }, one.label) as HTMLButtonElement);
    headings = [];
    const kids: HTMLElement[] = list.length > FIND_AT ? [find] : [];
    list.forEach((one, at) => {
      if (one.group !== undefined && one.group !== list[at - 1]?.group) {
        const heading = h("span", { class: "k-choice-group" }, one.group);
        headings.push([one.group, heading]);
        kids.push(heading);
      }
      kids.push(buttons[at] as HTMLButtonElement);
    });
    nodes.replaceChildren(...kids);
    if (list.length <= FIND_AT) find.value = "";
    sift();
    paint();
  };

  face.addEventListener("click", () => {
    // A press on a label around the choice goes to its first button, which is this one. A choice with no fold has nothing to open.
    if (!folds()) return;
    show(!open);
    if (open) options.onAct?.("open");
  });
  /** The letters of the typed word, and the time of the last one. */
  let word = "", wordAt = 0;
  /** This function gives the node of a typed letter, or undefined. One letter goes on from the chosen node, so the same letter again gives the next node. */
  const typedNode = (event: KeyboardEvent): ChoiceOption | undefined => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return undefined;
    const goesOn = word !== "" && event.timeStamp - wordAt < WORD_MS;
    if (!(goesOn ? /^[^]$/u : /^\p{L}$/u).test(event.key)) return undefined;
    word = (goesOn ? word : "") + event.key.toLowerCase();
    wordAt = event.timeStamp;
    const at = list.findIndex((one) => one.value === value) + (word.length === 1 ? 1 : 0);
    return [...list.slice(at), ...list.slice(0, at)].find((one) => one.off !== true && fits(one) && one.label.toLowerCase().startsWith(word));
  };
  // A folded choice takes the letters on its value button and stays folded, as a closed `select` does.
  face.addEventListener("keydown", (event) => {
    const next = typedNode(event);
    if (next === undefined) return;
    event.preventDefault();
    pick(next.value, false);
  });
  nodes.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && folds()) {
      event.preventDefault();
      event.stopPropagation();
      show(false);
      return;
    }
    // The keys of the search field move its cursor.
    if (event.target === find) return;
    const found = list.filter((one) => fits(one) && one.off !== true);
    const to = KEYS[event.key]?.(Math.max(0, found.findIndex((one) => one.value === value)), found.length);
    const next = to === undefined ? typedNode(event) : found[to];
    if (next === undefined) return;
    event.preventDefault();
    pick(next.value, false);
    buttons[list.indexOf(next)]?.focus();
  });
  // The search is not a change of the choice, so its events stay here.
  find.addEventListener("input", (event) => { event.stopPropagation(); sift(); });
  find.addEventListener("change", (event) => event.stopPropagation());
  host.addEventListener("focusin", () => {
    const form = host.closest("form");
    if (form === null || form === listened) return;
    listened = form;
    form.addEventListener("reset", () => { value = known(options.value); open = false; paint(); });
  });

  const setOptions = (next: readonly ChoiceOption[], wanted?: string): void => {
    const same = next.length === list.length && next.every((one, at) => one.value === list[at]?.value && one.label === list[at]?.label && one.hint === list[at]?.hint && one.group === list[at]?.group && one.off === list[at]?.off);
    const inside = !same && document.activeElement !== null && nodes.contains(document.activeElement);
    list = next;
    value = known(wanted ?? value);
    if (same) paint();
    else build();
    if (inside) focus();
  };
  Object.defineProperties(host, {
    value: { configurable: true, get: () => value, set: (next: string) => { value = known(next); paint(); } },
    disabled: { configurable: true, get: () => off, set: (next: boolean) => { off = next; paint(); } },
    setOptions: { configurable: true, value: setOptions },
    focus: { configurable: true, value: focus },
  });
  value = known(options.value);
  host.classList.add("k-choice");
  build();
  host.replaceChildren(face, nodes, ...(field ? [field] : []));
  return mounted("kit.choice-nodes", host) as ChoiceBox;
}

/** This function gives a new box with a choice. */
export function choiceNodes(options: ChoiceOptions): ChoiceBox {
  return choiceIn(h("span", { id: options.id }), options);
}

/** The count of the nodes that a text field suggests at one time. */
export const SUGGESTED = 6;

/**
 * This function gives the suggestions of a text field as nodes: the values that hold the typed text. A press writes the value into the field.
 * With `list`, the field holds words with commas between them. The nodes then complete the last word, and a word that the field holds shows no node.
 */
export function suggestNodes(field: HTMLInputElement, options: { readonly label: string; readonly values: readonly string[]; readonly list?: boolean | undefined; readonly onAct?: ((act: ChoiceAct) => void) | undefined }): HTMLElement {
  addChoiceStyle();
  const nodes = h("span", { class: "k-choice k-choice-nodes", role: "group", "aria-label": options.label });
  const draw = (): void => {
    const words = options.list === true ? field.value.split(",").map((word) => word.trim()) : [field.value.trim()];
    const typed = (words.at(-1) ?? "").toLowerCase();
    const held = new Set(words.map((word) => word.toLowerCase()));
    const found = options.values.filter((value) => value.toLowerCase().includes(typed) && !held.has(value.toLowerCase())).slice(0, SUGGESTED);
    nodes.hidden = found.length === 0;
    nodes.replaceChildren(...found.map((value) => h("button", {
      type: "button", class: "k-btn",
      onclick: () => {
        field.value = options.list === true ? [...words.slice(0, -1), value].join(", ") : value;
        options.onAct?.("choose");
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.focus();
      },
    }, value)));
  };
  field.addEventListener("input", draw);
  draw();
  return nodes;
}
