// The shapes panel: the visitor picks a shape and edits its data. checkShape checks the data, and the panel shows each
// viewer that accepts the shape. A tap on a viewer draws the data with it.
import { byId, h } from "@mark1russell7/site-pages/chrome";
import { SHAPES, checkShape, shapeById, shapeErrorText, viewersOf } from "@mark1russell7/splay/shapes";
import { SHAPE_SAMPLES } from "./shape-samples.ts";
import { SHAPE_VIEWS } from "./shape-views.ts";

export class ShapesPanel {
  private shapeId = "time-series";
  private viewerId: string | undefined;
  private readonly json = byId<HTMLTextAreaElement>("shape-json");
  private readonly status = byId("shape-status");
  private readonly viewers = byId("shape-viewers");
  private readonly out = byId("shape-out");
  private readonly fields = byId("shape-fields");
  // The width of the last render. A change of the height alone does not render again.
  private width = 0;

  constructor() {
    byId("shape-kind").replaceChildren(
      ...SHAPES.map((shape) => {
        const button = h("button", { type: "button", role: "radio", "data-shape": shape.id, "aria-checked": String(shape.id === this.shapeId) }, shape.title);
        button.addEventListener("click", () => this.pick(shape.id));
        return button;
      }),
    );
    this.json.addEventListener("input", () => this.render());
    new ResizeObserver(() => {
      if (this.out.clientWidth !== this.width) this.render();
    }).observe(this.out);
    this.pick(this.shapeId);
  }

  private pick(id: string): void {
    this.shapeId = id;
    this.viewerId = undefined;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#shape-kind button")) b.setAttribute("aria-checked", String(b.dataset["shape"] === id));
    this.json.value = JSON.stringify(SHAPE_SAMPLES[id], null, 2);
    const shape = shapeById(id)!;
    this.fields.replaceChildren(
      h("p", { class: "hint" }, shape.description),
      ...shape.parts.map((part) =>
        h(
          "p",
          { class: "shape-part" },
          h("code", {}, part.name),
          part.fields.length === 0 ? " any fields" : "",
          ...part.fields.map((f) => h("span", { class: "field", "data-role": f.role, title: f.description }, h("code", {}, f.name + (f.optional ? "?" : "")), ` ${f.kind}, ${f.role}`)),
        ),
      ),
    );
    this.render();
  }

  private render(): void {
    const shape = shapeById(this.shapeId)!;
    let input: unknown;
    try {
      input = JSON.parse(this.json.value);
    } catch (error) {
      this.fail(`Not JSON: ${(error as Error).message}`);
      return;
    }
    const result = checkShape(shape, input);
    if (result.tag === "err") {
      this.fail(shapeErrorText(result.error));
      return;
    }
    const rows = Object.values(result.value).reduce((n, part) => n + part.length, 0);
    this.status.dataset["state"] = "ok";
    this.status.textContent = `checkShape: ok, ${rows} rows.`;
    const accepting = viewersOf(SHAPE_VIEWS, shape.id);
    if (!accepting.some((v) => v.id === this.viewerId)) this.viewerId = accepting[0]?.id;
    this.viewers.replaceChildren(
      ...accepting.map((v) => {
        const button = h("button", { type: "button", role: "radio", "data-viewer": v.id, "aria-checked": String(v.id === this.viewerId) }, v.title, v.accepts.includes("*") ? h("span", { class: "any" }, " any shape") : "");
        button.addEventListener("click", () => {
          this.viewerId = v.id;
          this.render();
        });
        return button;
      }),
    );
    const view = accepting.find((v) => v.id === this.viewerId)!;
    this.out.classList.remove("stale");
    this.out.dataset["viewer"] = view.id;
    this.width = this.out.clientWidth;
    this.out.innerHTML = view.render(result.value, Math.max(240, Math.min(640, this.width || 480)), shape);
  }

  private fail(text: string): void {
    this.status.dataset["state"] = "error";
    this.status.textContent = text;
    this.out.classList.add("stale");
  }
}
