import { describe, expect, it } from "vitest";
import { SHAPES, checkShape, shapeById, viewersOf } from "@mark1russell7/splay/shapes";
import { SHAPE_SAMPLES } from "./shape-samples.ts";
import { SHAPE_VIEWS, esc } from "./shape-views.ts";

describe("the shapes demo", () => {
  it("has a sample for each shape, and each sample passes its shape", () => {
    expect(Object.keys(SHAPE_SAMPLES).sort()).toEqual(SHAPES.map((s) => s.id).sort());
    for (const shape of SHAPES) expect(checkShape(shape, SHAPE_SAMPLES[shape.id]).tag, shape.id).toBe("ok");
  });

  it("draws each sample with each viewer that accepts its shape", () => {
    for (const shape of SHAPES) {
      const result = checkShape(shape, SHAPE_SAMPLES[shape.id]);
      if (result.tag !== "ok") throw new Error(shape.id);
      const views = viewersOf(SHAPE_VIEWS, shape.id);
      expect(views.at(-1)?.id, shape.id).toBe("table");
      for (const view of views) expect(view.render(result.value, 480, shape), `${view.id} of ${shape.id}`).toMatch(/^<(svg|table|div)/);
    }
  });

  it("gives the viewers that name a shape before the table", () => {
    expect(viewersOf(SHAPE_VIEWS, "categories").map((v) => v.id)).toEqual(["bars", "table"]);
    expect(viewersOf(SHAPE_VIEWS, "graph").map((v) => v.id)).toEqual(["table"]);
  });

  it("escapes the text of the data", () => {
    const shape = shapeById("categories")!;
    const result = checkShape(shape, { items: [{ name: "<b>x</b>", value: 1 }] });
    if (result.tag !== "ok") throw new Error("check");
    for (const view of viewersOf(SHAPE_VIEWS, "categories")) expect(view.render(result.value, 480, shape)).not.toContain("<b>");
    expect(esc(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });

  it("shows a time of the table as an ISO text", () => {
    const shape = shapeById("lanes")!;
    const result = checkShape(shape, { spans: [{ lane: "a", start: "2026-12-01T09:00:00Z", end: "2026-12-01T09:30:00Z" }] });
    if (result.tag !== "ok") throw new Error("check");
    expect(SHAPE_VIEWS.find((v) => v.id === "table")!.render(result.value, 480, shape)).toContain("2026-12-01T09:00Z");
  });
});
