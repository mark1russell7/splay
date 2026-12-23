// Tests of the toggle of the kit, with a fake document.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setToggle, toggle, TOGGLE_STYLE, toggleOn } from "../kit.js";
import { fakePage, type FakeEl, type FakePage } from "./kit-fixtures.js";

let page: FakePage;
beforeEach(() => {
  page = fakePage();
  vi.stubGlobal("document", page.document);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const fake = (node: unknown): FakeEl => node as FakeEl;
const switchOf = (row: FakeEl): FakeEl => row.querySelector("button.k-toggle") as FakeEl;

describe("the toggle of the kit", () => {
  it("gives one row with the label and a switch that tells its state by aria-checked, and adds its style one time", () => {
    const row = fake(toggle({ label: "Notifications", on: false, id: "notify-row" }));
    toggle({ label: "Other", on: true });
    expect([row.getAttribute("id"), row.textContent]).toEqual(["notify-row", "Notifications"]);
    expect(Object.fromEntries(switchOf(row).attrs)).toMatchObject({ role: "switch", "aria-checked": "false", "aria-labelledby": "notify-row-label", type: "button" });
    expect(page.head.kids).toHaveLength(1);
    expect(TOGGLE_STYLE).toContain(".k-toggle[aria-checked='true']");
  });

  it("gives each switch with no id the name of its own row", () => {
    const names = [toggle({ label: "Sounds", on: false }), toggle({ label: "Lights", on: false })].map((row) => {
      const label = fake(row).querySelector("span.k-toggle-label") as FakeEl;
      expect(switchOf(fake(row)).getAttribute("aria-labelledby")).toBe(label.getAttribute("id"));
      return label.getAttribute("id");
    });
    expect(new Set(names).size).toBe(2);
  });

  it("shows the asked state at once, keeps the row pending while the act runs, and lets the page set the true state", async () => {
    let finish: () => void = () => undefined;
    const asked: boolean[] = [];
    const row = toggle({ label: "Notifications", on: false, onChange: (on) => { asked.push(on); return new Promise<void>((resolve) => { finish = resolve; }); } });
    const button = switchOf(fake(row));
    button.fire("click");
    expect([asked, toggleOn(row), row.hasAttribute("data-pending")]).toEqual([[true], true, true]);
    // A second press while the act runs does nothing.
    button.fire("click");
    expect(asked).toEqual([true]);
    // The browser refused: the page sets the true state, and the switch cannot change.
    setToggle(row, false, true);
    finish();
    await vi.waitFor(() => expect(row.hasAttribute("data-pending")).toBe(false));
    expect([toggleOn(row), button.disabled]).toEqual([false, true]);
    button.fire("click");
    expect(asked).toEqual([true]);
  });

  it("goes back to its state before the press when the act fails, and gives the error to the page", async () => {
    const errors: unknown[] = [];
    const fault = new Error("The write failed.");
    const row = toggle({ label: "Sounds", on: true, onChange: () => Promise.reject(fault), onError: (error) => errors.push(error) });
    switchOf(fake(row)).fire("click");
    expect(toggleOn(row)).toBe(false);
    await vi.waitFor(() => expect(errors).toEqual([fault]));
    expect([toggleOn(row), row.hasAttribute("data-pending")]).toEqual([true, false]);
  });
});
