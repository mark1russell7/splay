// Tests of the choice of the kit. The package has no DOM, so the tests give the part a small fake document.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHOICE_STYLE, choiceNodes, SUGGESTED, suggestNodes, type ChoiceBox, type ChoiceOption } from "../kit.js";
import { FakeEl, fakePage, type FakePage } from "./kit-fixtures.js";

let page: FakePage;
beforeEach(() => {
  page = fakePage();
  vi.stubGlobal("document", page.document);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const ORDERS: readonly ChoiceOption[] = [{ value: "new", label: "Newest first" }, { value: "old", label: "Oldest first" }, { value: "name", label: "By name", hint: "From A to Z" }];
const MANY: readonly ChoiceOption[] = Array.from({ length: 7 }, (_one, at) => ({ value: `bed-${at}`, label: `Bed ${at}` }));

/** The parts of a choice: its value button, the box of its nodes, and the nodes. */
const partsOf = (box: ChoiceBox) => {
  const host = box as unknown as FakeEl;
  const [face, nodes, field] = host.kids as FakeEl[];
  return { host, face: face!, nodes: nodes!, field, node: (at: number) => nodes!.kids[at] as FakeEl };
};
/** The words of the suggestions that show. */
const suggested = (nodes: HTMLElement): string[] => (nodes.hidden ? [] : ((nodes as unknown as FakeEl).kids as FakeEl[]).map((one) => one.textContent));
const marked = (box: ChoiceBox): string[] => (partsOf(box).nodes.kids as FakeEl[]).filter((one) => one.getAttribute("aria-checked") === "true").map((one) => one.textContent);

describe("the choice of the kit", () => {
  it("shows each option of a short choice as a node, with the first one marked, and adds its style one time", () => {
    const box = choiceNodes({ label: "Order", options: ORDERS });
    choiceNodes({ label: "Other", options: ORDERS });
    const { host, face, nodes, node } = partsOf(box);
    expect([face.hidden, nodes.hidden]).toEqual([true, false]);
    expect([nodes.getAttribute("role"), nodes.getAttribute("aria-label")]).toEqual(["radiogroup", "Order"]);
    expect((nodes.kids as FakeEl[]).map((one) => [one.getAttribute("role"), one.textContent, one.tabIndex])).toEqual([["radio", "Newest first", 0], ["radio", "Oldest first", -1], ["radio", "By name", -1]]);
    expect(node(2).getAttribute("title")).toBe("From A to Z");
    expect([box.value, marked(box)]).toEqual(["new", ["Newest first"]]);
    expect(host.getAttribute("class")).toBe("k-choice");
    expect(page.head.kids).toHaveLength(1);
    expect(CHOICE_STYLE).toContain("[aria-checked='true']");
  });

  it("gives the value and one event for a press, and no event for the same node or for a value of the page", () => {
    const picked: string[] = [];
    let changes = 0;
    const acts: string[] = [];
    const box = choiceNodes({ label: "Order", options: ORDERS, value: "old", onPick: (value) => picked.push(value), onAct: (act) => acts.push(act) });
    partsOf(box).host.addEventListener("change", () => { changes += 1; });
    partsOf(box).node(2).fire("click");
    partsOf(box).node(2).fire("click");
    expect([box.value, marked(box), picked, changes]).toEqual(["name", ["By name"], ["name"], 1]);
    box.value = "new";
    expect([box.value, marked(box), picked, changes]).toEqual(["new", ["Newest first"], ["name"], 1]);
    expect(acts).toEqual(["choose"]);
  });

  it("folds a long choice to its value, opens its nodes in the page, and closes them after a choice and after Escape", () => {
    const acts: string[] = [];
    const box = choiceNodes({ label: "Bed", options: MANY, value: "bed-2", onAct: (act) => acts.push(act) });
    const { host, face, nodes, node } = partsOf(box);
    expect([face.hidden, nodes.hidden, face.textContent, face.getAttribute("aria-label"), face.getAttribute("aria-expanded")]).toEqual([false, true, "Bed 2", "Bed: Bed 2", "false"]);
    face.fire("click");
    expect([nodes.hidden, host.hasAttribute("data-open"), face.getAttribute("aria-expanded"), page.focused() === node(2)]).toEqual([false, true, "true", true]);
    node(5).fire("click");
    expect([box.value, nodes.hidden, face.textContent, page.focused() === face]).toEqual(["bed-5", true, "Bed 5", true]);
    face.fire("click");
    expect(nodes.fire("keydown", "Escape").prevented).toBe(true);
    expect([box.value, nodes.hidden, host.hasAttribute("data-open")]).toEqual(["bed-5", true, false]);
    expect(acts).toEqual(["open", "choose", "open"]);
  });

  it("moves and chooses with the arrow keys, Home and End, and leaves each other key to the page", () => {
    const box = choiceNodes({ label: "Order", options: ORDERS });
    const { nodes, node } = partsOf(box);
    const values = ["ArrowRight", "ArrowDown", "ArrowRight", "ArrowLeft", "Home", "ArrowUp", "Home", "End"].map((key) => (nodes.fire("keydown", key), box.value));
    expect(values).toEqual(["old", "name", "new", "name", "new", "name", "new", "name"]);
    expect(page.focused()).toBe(node(2));
    expect([nodes.fire("keydown", "Tab").prevented, nodes.fire("keydown", "Escape").prevented, box.value]).toEqual([false, false, "name"]);
  });

  it("goes to the node of the typed letters, starts a new word after a pause, and leaves a digit and a letter of no node to the page", () => {
    const box = choiceNodes({ label: "To", options: ["Choose a place", "The workspace Tools", "Clay Tool", "Clay Two", "3 sheds"].map((label) => ({ value: label, label })) });
    const { nodes } = partsOf(box);
    const type = (key: string, at: number): [boolean, string] => [nodes.fire("keydown", key, at).prevented, box.value];
    expect(["C", "l", "a", "y", " ", "T", "w"].map((key, i) => type(key, 1000 + i * 100)[1])).toEqual([...Array<string>(6).fill("Clay Tool"), "Clay Two"]);
    // The same letter after a pause gives the next node with that letter, and then the first one again.
    expect([type("c", 5000), type("c", 9000), type("t", 13_000)]).toEqual([[true, "Choose a place"], [true, "Clay Tool"], [true, "The workspace Tools"]]);
    expect(partsOf(box).face.fire("keydown", "c", 15_000).prevented).toBe(true);
    expect(box.value).toBe("Clay Tool");
    box.value = "The workspace Tools";
    expect([type("3", 17_000), type("x", 21_000)]).toEqual([[false, "The workspace Tools"], [false, "The workspace Tools"]]);
  });

  it("does not open for a press on its hidden value button, as a label around the choice makes it", () => {
    const box = choiceNodes({ label: "Order", options: ORDERS });
    partsOf(box).face.fire("click");
    expect([partsOf(box).host.hasAttribute("data-open"), page.focused()]).toEqual([false, null]);
  });

  it("takes new options: it keeps a value that stays, falls back to the first option, and keeps the nodes and the focus", () => {
    const box = choiceNodes({ label: "Order", options: ORDERS, value: "name" });
    const before = partsOf(box).node(2);
    box.setOptions(ORDERS.map((one) => ({ ...one })));
    expect(partsOf(box).node(2)).toBe(before);
    before.focus();
    box.setOptions([...ORDERS, { value: "size", label: "By size" }]);
    expect([partsOf(box).node(2) === before, page.focused() === partsOf(box).node(2), box.value]).toEqual([false, true, "name"]);
    box.setOptions([{ value: "old", label: "Oldest first" }]);
    expect(box.value).toBe("old");
    box.setOptions(ORDERS, "name");
    expect(box.value).toBe("name");
    box.setOptions([]);
    expect(box.value).toBe("");
  });

  it("puts its value in a hidden field of the form, and a reset gives the first value back", () => {
    const form = new FakeEl("form");
    const box = choiceNodes({ label: "Scope", name: "scope", options: ORDERS, value: "old" });
    const { host, field, node } = partsOf(box);
    host.form = form;
    expect([field!.getAttribute("type"), field!.getAttribute("name"), field!.value]).toEqual(["hidden", "scope", "old"]);
    host.fire("focusin");
    host.fire("focusin");
    node(2).fire("click");
    expect(field!.value).toBe("name");
    expect(form.listeners.get("reset")).toHaveLength(1);
    form.fire("reset");
    expect([box.value, field!.value]).toEqual(["old", "old"]);
  });

  it("puts the heading of each group before its nodes, and gives the events input and change", () => {
    const box = choiceNodes({ label: "Table", options: [{ value: "a", label: "Parts", group: "Home" }, { value: "b", label: "Beds", group: "Home" }, { value: "c", label: "Paths", group: "Work" }] });
    const { host, nodes } = partsOf(box);
    expect((nodes.kids as FakeEl[]).map((one) => `${one.tag}:${one.textContent}`)).toEqual(["span:Home", "button:Parts", "button:Beds", "span:Work", "button:Paths"]);
    const events: string[] = [];
    for (const type of ["input", "change"]) host.addEventListener(type, () => events.push(type));
    (nodes.kids[4] as FakeEl).fire("click");
    expect([box.value, events]).toEqual(["c", ["input", "change"]]);
  });

  it("finds a node of a long list by its words or its group, moves only in the found nodes, and shows each node again at the next open", () => {
    const beds = Array.from({ length: 25 }, (_one, at) => ({ value: `bed-${at}`, label: `Bed ${at}`, group: at < 20 ? "North" : "South" }));
    const box = choiceNodes({ label: "Bed", options: beds });
    const { face, nodes } = partsOf(box);
    const [find] = nodes.kids as FakeEl[];
    const shown = (): string[] => (nodes.kids as FakeEl[]).slice(1).filter((one) => !one.hidden).map((one) => one.textContent);
    face.fire("click");
    expect([find!.getAttribute("type"), shown().length]).toEqual(["search", 27]);
    find!.value = "bed 2";
    find!.fire("input");
    expect(shown()).toEqual(["North", "Bed 2", "South", "Bed 20", "Bed 21", "Bed 22", "Bed 23", "Bed 24"]);
    nodes.fire("keydown", "End");
    expect(box.value).toBe("bed-24");
    find!.value = "south";
    find!.fire("input");
    expect(shown()).toEqual(["South", "Bed 20", "Bed 21", "Bed 22", "Bed 23", "Bed 24"]);
    nodes.fire("keydown", "Escape");
    face.fire("click");
    expect([find!.value, shown().length]).toEqual(["", 27]);
  });

  it("shows an option that nobody can choose, and no key and no start value goes to it", () => {
    const box = choiceNodes({ label: "Order", options: [{ value: "none", label: "None", off: true }, ...ORDERS] });
    expect([box.value, partsOf(box).node(0).disabled, partsOf(box).node(1).disabled]).toEqual(["new", true, false]);
    partsOf(box).nodes.fire("keydown", "Home");
    expect(box.value).toBe("new");
    partsOf(box).nodes.fire("keydown", "ArrowLeft");
    expect(box.value).toBe("name");
    // The page can still show such a value, for example the place of today.
    box.value = "none";
    expect(marked(box)).toEqual(["None"]);
  });

  it("disables each button, and takes a press again after it", () => {
    const box = choiceNodes({ label: "Order", options: ORDERS });
    box.disabled = true;
    expect([box.disabled, partsOf(box).face.disabled, partsOf(box).node(0).disabled]).toEqual([true, true, true]);
    box.disabled = false;
    partsOf(box).node(1).fire("click");
    expect(box.value).toBe("old");
  });
});

describe("the suggestions of a text field", () => {
  const field = (value = ""): { el: FakeEl; input: HTMLInputElement } => {
    const el = Object.assign(new FakeEl("input"), { value });
    return { el, input: el as unknown as HTMLInputElement };
  };

  it("shows the values that hold the typed text, writes a pressed value into the field and tells the page", () => {
    const { el, input } = field();
    const acts: string[] = [];
    const nodes = suggestNodes(input, { label: "Categories", values: ["Fruit", "Bread", "Frozen", "Fish", "Tea", "Milk", "Eggs"], onAct: (act) => acts.push(act) });
    expect(suggested(nodes)).toHaveLength(SUGGESTED);
    const told: string[] = [];
    el.addEventListener("input", () => told.push(el.value));
    el.value = "fr";
    el.fire("input");
    expect(suggested(nodes)).toEqual(["Fruit", "Frozen"]);
    ((nodes as unknown as FakeEl).kids[1] as FakeEl).fire("click");
    // The field holds the whole value, so no node is left.
    expect([el.value, told.at(-1), suggested(nodes), page.focused() === el]).toEqual(["Frozen", "Frozen", [], true]);
    expect(acts).toEqual(["choose"]);
    // The field takes a word that is not in the values.
    el.value = "Snacks";
    el.fire("input");
    expect([el.value, suggested(nodes)]).toEqual(["Snacks", []]);
  });

  it("completes the last word of a list, and leaves out the words that the field holds", () => {
    const { el, input } = field("logo, ");
    const nodes = suggestNodes(input, { label: "Tags", values: ["logo", "blue", "blank"], list: true });
    expect(suggested(nodes)).toEqual(["blue", "blank"]);
    el.value = "logo, bla";
    el.fire("input");
    ((nodes as unknown as FakeEl).kids[0] as FakeEl).fire("click");
    expect([el.value, suggested(nodes)]).toEqual(["logo, blank", []]);
  });
});
