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

  it("gives the figures, the sequence, the options and the text their viewers", () => {
    const first = (id: string): string[] => viewersOf(SHAPE_VIEWS, id).map((v) => v.id);
    expect([first("figures"), first("sequence"), first("options"), first("text")]).toEqual([["tiles", "table"], ["steps", "table"], ["cards", "table"], ["prose", "table"]]);
  });

  const drawn = (id: string, data: unknown = SHAPE_SAMPLES[id]): string => {
    const shape = shapeById(id)!;
    const result = checkShape(shape, data);
    if (result.tag !== "ok") throw new Error(id);
    return viewersOf(SHAPE_VIEWS, id)[0]!.render(result.value, 480, shape);
  };

  it("shows the interval, the unit and the tone of a figure as text", () => {
    const html = drawn("figures");
    expect(html).toContain('<span class="num">4.20</span> <span class="unit">min</span>');
    expect(html).toContain('<span class="range">3.80 to 5.10</span>');
    expect(html).toContain('<span class="tone" data-tone="good">good</span>');
    expect(drawn("figures", { figures: [{ label: "a", value: 1, lo: 0 }, { label: "b", value: 1, hi: 2 }] })).toMatch(/from 0<.*up to 2</);
  });

  it("marks the recommended choice, and gives each choice its measures", () => {
    const html = drawn("options");
    expect(html.match(/data-recommended="true"/g)).toHaveLength(1);
    expect(html).toContain('data-recommended="true"><span class="option-title">Medium</span><span class="pick">Recommended</span>');
    expect(html.match(/<dt>wait<\/dt>/g)).toHaveLength(3);
    expect(drawn("options", { options: [{ id: 1, title: "One" }] })).toBe('<div class="shape-cards"><div class="option"><span class="option-title">One</span></div></div>');
  });

  it("shows the label, the title and the state of each row of a sequence", () => {
    expect(drawn("sequence", { items: [{ title: "First", at: "09:00", state: "done" }, { title: "Then" }] })).toBe(
      '<div class="shape-steps"><ol><li><span class="at">09:00</span><span class="step-title">First</span><span class="state">done</span></li><li><span class="step-title">Then</span></li></ol></div>',
    );
  });

  it("shows a text as text and not as HTML", () => {
    const html = drawn("text");
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt;");
    expect(html).not.toContain("<b>");
    expect(drawn("figures", { figures: [{ label: "<i>x</i>", value: 1, tone: '"><i>' }] })).not.toContain("<i>");
  });

  it("escapes the text of the data", () => {
    const shape = shapeById("categories")!;
    const result = checkShape(shape, { items: [{ name: "<b>x</b>", value: 1 }] });
    if (result.tag !== "ok") throw new Error("check");
    for (const view of viewersOf(SHAPE_VIEWS, "categories")) expect(view.render(result.value, 480, shape)).not.toContain("<b>");
    expect(esc(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });

  it("shows the text tables of each document, and escapes the text of a page", () => {
    const captions = (id: string, data: unknown): string[] => {
      const shape = shapeById(id)!;
      const result = checkShape(shape, data);
      if (result.tag === "err") throw new Error(`the data of ${id} does not pass`);
      const html = SHAPE_VIEWS.find((v) => v.id === "table")!.render(result.value, 480, shape);
      expect(html).not.toContain("<script");
      return [...html.matchAll(/<caption>(.*?)<\/caption>/g)].map((m) => m[1]!);
    };
    expect(captions("board", SHAPE_SAMPLES["board"])).toEqual(["Shapes (4)"]);
    expect(captions("room", SHAPE_SAMPLES["room"])).toEqual(["Objects (1)", "Walls (4)", "Openings (2)"]);
    expect(captions("geo-map", SHAPE_SAMPLES["geo-map"])).toEqual(["Features (2)", "Sources (2)"]);
    expect(captions("page", { pages: [{ title: "<script>", text: "<script>alert(1)</script>" }] })).toEqual(["Page (1)"]);
  });

  it("shows a time of the table as an ISO text", () => {
    const shape = shapeById("lanes")!;
    const result = checkShape(shape, { spans: [{ lane: "a", start: "2026-12-01T09:00:00Z", end: "2026-12-01T09:30:00Z" }] });
    if (result.tag !== "ok") throw new Error("check");
    expect(SHAPE_VIEWS.find((v) => v.id === "table")!.render(result.value, 480, shape)).toContain("2026-12-01T09:00Z");
  });
});
