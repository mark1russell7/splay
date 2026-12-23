import { describe, expect, it } from "vitest";
import { bindErrorText, bindLive, bindOnce, checkBinding, proposeBindings, type Binding, type SourceAdapters } from "@mark1russell7/splay/bind";
import { viewersOf } from "@mark1russell7/splay/shapes";
import { LEAST_STEP, LEAST_VALUES, RowList, VISITS, VISIT_FIELDS, VISIT_LIST, VISIT_ROWS, badVisitRow, bindingOf, drawWidth, listAdapter, runStep, visitRow } from "./bind-demo.ts";
import { SHAPE_VIEWS } from "./shape-views.ts";

describe("the bindings demo", () => {
  const proposals = proposeBindings(VISIT_LIST);
  const proposalOf = (shape: string): Binding => bindingOf(VISITS, proposals.find((p) => p.shape === shape)!);
  const start = (): { list: RowList; adapters: SourceAdapters } => {
    const list = new RowList(VISIT_ROWS);
    return { list, adapters: { list: listAdapter({ visits: list }) } };
  };
  const follow = (binding: Binding, adapters: SourceAdapters): { texts: string[]; stop: () => void } => {
    const texts: string[] = [];
    const stop = bindLive(binding, adapters, {}, (result) => {
      texts.push(result.tag === "ok" ? `ok ${Object.values(result.value.data)[0]!.length}` : bindErrorText(result.error));
    });
    return { texts, stop };
  };

  it("proposes the shapes that the fields of the source can fill, the best fit first", () => {
    expect(proposals.map((p) => `${p.shape} ${p.score}`)).toEqual([
      "time-series 6",
      "figures 6",
      "categories 4",
      "distribution 3",
      "tree 3",
      "sequence 3",
      "options 3",
      "table 0",
    ]);
    // The source has many rows, so the text, which has one row, is not a proposal.
    expect(proposeBindings(VISIT_FIELDS).map((p) => p.shape)).toContain("text");
    expect(proposals[0]!.map).toEqual({ points: { fields: { time: "day", value: "visits" } } });
  });

  it("gives a binding that passes the check for each proposal", () => {
    for (const proposal of proposals) expect(checkBinding(bindingOf(VISITS, proposal)).tag, proposal.shape).toBe("ok");
  });

  it("draws the first proposal with each viewer of its shape", async () => {
    const bound = await bindOnce(proposalOf("time-series"), start().adapters);
    if (bound.tag !== "ok") throw new Error(bindErrorText(bound.error));
    expect(bound.value.data["points"]).toHaveLength(5);
    const views = viewersOf(SHAPE_VIEWS, bound.value.shape.id);
    expect(views.map((v) => v.id)).toEqual(["line", "table"]);
    for (const view of views) expect(view.render(bound.value.data, 480, bound.value.shape), view.id).toMatch(/^<(svg|table)/);
  });

  it("follows the list: each change gives a result, and a bad row names its source field", () => {
    const { list, adapters } = start();
    const { texts, stop } = follow(proposalOf("time-series"), adapters);
    list.add(visitRow(5));
    list.add(badVisitRow(6));
    list.reset();
    stop();
    list.add(visitRow(5));
    expect(texts).toEqual(["ok 5", "ok 6", '$.points[6].value (source field "visits"): expected number, found string', "ok 5"]);
  });

  it("refuses the seventh row of the figures", () => {
    const { list, adapters } = start();
    const { texts } = follow(proposalOf("figures"), adapters);
    list.add(visitRow(5));
    list.add(visitRow(6));
    expect(texts).toEqual(["ok 5", "ok 6", "$.figures: expected array of 1 to 6 rows (it has 7), found array"]);
  });

  it("filters the rows with a step that reads the page state", async () => {
    const binding = bindingOf(VISITS, proposals[0]!, [LEAST_STEP]);
    const counts: number[] = [];
    for (const least of LEAST_VALUES) {
      const bound = await bindOnce(binding, start().adapters, { runStep, state: { least } });
      if (bound.tag !== "ok") throw new Error(bindErrorText(bound.error));
      counts.push(bound.value.data["points"]!.length);
    }
    expect(LEAST_VALUES).toEqual([null, 130, 150]);
    expect(counts).toEqual([5, 3, 1]);
  });

  it("gives an error for a list that the host does not have", async () => {
    const { adapters } = start();
    const binding: Binding = { ...proposalOf("table"), source: { kind: "list", name: "none" } };
    const once = await bindOnce(binding, adapters);
    expect(once.tag === "err" && once.error.stage).toBe("source");
    expect(follow(binding, adapters).texts).toEqual(['source output $: expected output of the source, found string: no list has the name "none"']);
  });

  it("gives a drawing the full width of its figure, also on a wide page", () => {
    // At 1280 px the box of the figures is wider than 640 px. The line fills its figure.
    expect(drawWidth(1100)).toBe(1074);
    expect(drawWidth(300)).toBe(274);
    expect(drawWidth(100)).toBe(240);
    expect(drawWidth(0)).toBe(480);
  });

  it("makes each row with no clock", () => {
    expect(visitRow(0)).toEqual({ day: "2026-11-30T12:00:00Z", visits: 120, weekday: "Mon" });
    expect(visitRow(7)).toEqual({ day: "2026-12-07T12:00:00Z", visits: 131, weekday: "Mon 2" });
  });
});
