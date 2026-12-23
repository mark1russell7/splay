// The bindings panel: a list of rows in memory is a live source. proposeBindings gives the bindings that the fields of
// its rows can fill. bindLive follows the source through the binding of the text box: each change of the rows goes
// through the check, then each viewer that accepts the shape draws the same data. No code knows a pair of a source
// and a viewer. The filter step is a query of the binding, and it reads the page state.
import { byId, h } from "@mark1russell7/site-pages/chrome";
import { bindErrorText, bindLive, proposeBindings, type Binding, type Bound, type SourceAdapters } from "@mark1russell7/splay/bind";
import { shapeById, viewersOf } from "@mark1russell7/splay/shapes";
import { LEAST_STEP, LEAST_VALUES, RowList, VISITS, VISIT_FIELDS, VISIT_LIST, VISIT_ROWS, badVisitRow, bindingOf, drawWidth, listAdapter, runStep, visitRow } from "./bind-demo.ts";
import { SHAPE_VIEWS } from "./shape-views.ts";

export class BindPanel {
  private readonly list = new RowList(VISIT_ROWS);
  private readonly adapters: SourceAdapters = { list: listAdapter({ visits: this.list }) };
  private readonly proposals = proposeBindings(VISIT_LIST);
  private readonly json = byId<HTMLTextAreaElement>("bind-json");
  private readonly status = byId("bind-status");
  private readonly out = byId("bind-out");
  // The index of the next row of the source.
  private next = VISIT_ROWS.length;
  private stop: () => void = () => {};
  // The index of the proposal of the text box, the filter step and the page state that the step reads.
  private picked = 0;
  private filtered = false;
  private least: number | null = null;
  private bound: Bound | undefined;
  // The width of the last drawing. A change of the height alone does not draw again.
  private width = 0;

  constructor() {
    byId("bind-fields").replaceChildren(
      ...VISIT_FIELDS.map((f) => h("span", { class: "field", "data-role": f.role ?? "" }, h("code", {}, f.name), ` ${f.kind}${f.role === undefined ? "" : `, ${f.role}`}`)),
    );
    byId("bind-proposals").replaceChildren(
      ...this.proposals.map((proposal, index) => {
        const button = h("button", { type: "button", role: "radio", "data-shape": proposal.shape, "aria-checked": "false" }, shapeById(proposal.shape)!.title, h("code", {}, `fit ${proposal.score}`));
        button.addEventListener("click", () => this.pick(index));
        return button;
      }),
    );
    byId("bind-add").addEventListener("click", () => this.list.add(visitRow(this.next++)));
    byId("bind-bad").addEventListener("click", () => this.list.add(badVisitRow(this.next++)));
    byId("bind-reset").addEventListener("click", () => {
      this.next = VISIT_ROWS.length;
      this.list.reset();
    });
    const step = byId("bind-step");
    step.addEventListener("click", () => {
      this.filtered = !this.filtered;
      step.setAttribute("aria-pressed", String(this.filtered));
      this.pick(this.picked);
    });
    byId("bind-least").replaceChildren(
      ...LEAST_VALUES.map((value) => {
        const button = h("button", { type: "button", role: "radio", "data-least": String(value), "aria-checked": String(value === this.least) }, String(value));
        button.addEventListener("click", () => {
          this.least = value;
          for (const b of document.querySelectorAll<HTMLButtonElement>("#bind-least button")) b.setAttribute("aria-checked", String(b === button));
          this.follow();
        });
        return button;
      }),
    );
    const count = byId("bind-count");
    this.list.follow((rows) => {
      count.textContent = `${rows.length} rows`;
    });
    this.json.addEventListener("input", () => this.follow());
    new ResizeObserver(() => {
      if (this.out.clientWidth !== this.width) this.draw();
    }).observe(this.out);
    this.pick(0);
  }

  /** This function writes the binding of a proposal into the text box, and follows the source with it. */
  private pick(index: number): void {
    this.picked = index;
    const proposal = this.proposals[index]!;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#bind-proposals button")) b.setAttribute("aria-checked", String(b.dataset["shape"] === proposal.shape));
    this.json.value = JSON.stringify(bindingOf(VISITS, proposal, this.filtered ? [LEAST_STEP] : []), null, 2);
    this.follow();
  }

  /** This function stops the last follow, and follows the source with the binding of the text box. */
  private follow(): void {
    this.stop();
    this.stop = () => {};
    let binding: unknown;
    try {
      binding = JSON.parse(this.json.value);
    } catch (error) {
      this.fail(`Not JSON: ${(error as Error).message}`);
      return;
    }
    // bindLive checks the document first, so a text that is not a binding gives an error with its path.
    this.stop = bindLive(binding as Binding, this.adapters, { runStep, state: { least: this.least } }, (result) => {
      if (result.tag === "err") {
        this.fail(bindErrorText(result.error));
        return;
      }
      this.bound = result.value;
      const rows = Object.values(result.value.data).reduce((n, part) => n + part.length, 0);
      const views = viewersOf(SHAPE_VIEWS, result.value.shape.id).length;
      this.status.dataset["state"] = "ok";
      this.status.textContent = `bindLive: ok, ${rows} ${rows === 1 ? "row" : "rows"} in ${views} ${views === 1 ? "viewer" : "viewers"}.`;
      this.out.classList.remove("stale");
      this.draw();
    });
  }

  /** This function draws the last good data with each viewer that accepts its shape. */
  private draw(): void {
    const bound = this.bound;
    if (bound === undefined) return;
    this.width = this.out.clientWidth;
    const width = drawWidth(this.width);
    this.out.dataset["shape"] = bound.shape.id;
    this.out.replaceChildren(
      ...viewersOf(SHAPE_VIEWS, bound.shape.id).map((view) => {
        const box = h("div", { class: "bind-draw" });
        box.innerHTML = view.render(bound.data, width, bound.shape);
        return h("figure", { class: "bind-fig", "data-viewer": view.id }, h("figcaption", {}, view.title, view.accepts.includes("*") ? h("span", { class: "any" }, " any shape") : ""), box);
      }),
    );
  }

  private fail(text: string): void {
    this.status.dataset["state"] = "error";
    this.status.textContent = text;
    this.out.classList.add("stale");
  }
}
