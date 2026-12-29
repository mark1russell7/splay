// Tests of the records of the usual viewers of a chart document, and of the links that a part can draw.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkCatalog, checkRecordTests, rank, type ModuleAddress } from "../catalog.js";
import { CHOICE_VIEWERS, proposeCharts } from "../chart.js";
import { CHART_VIEWER_IDS, chartViewers, type ChartViewerId } from "../chart-viewers.js";
import { dataHref, safeHref } from "../links.js";

const draws = (id: string): ModuleAddress => ({ href: "/shared/charts.js", export: `${id.slice(6)}Chart` });
const modules = Object.fromEntries(CHART_VIEWER_IDS.map((id) => [id, draws(id)])) as Record<ChartViewerId, ModuleAddress>;
const all = chartViewers(modules);

describe("the viewers of a chart document", () => {
  it("are a good catalog with the ids of the chart choices, and each fixture holds", () => {
    expect(checkCatalog(all)).toMatchObject({ tag: "ok" });
    expect(all.map(({ id }) => id)).toEqual(CHART_VIEWER_IDS);
    expect(CHART_VIEWER_IDS).toEqual(expect.arrayContaining(Object.values(CHOICE_VIEWERS)));
    for (const record of all) expect(checkRecordTests(record), record.id).toEqual([]);
  });

  it("have a record only for a module of the host, in the same order", async () => {
    await fc.assert(
      fc.property(fc.shuffledSubarray([...CHART_VIEWER_IDS]), (ids) => {
        const some = chartViewers(Object.fromEntries(ids.map((id) => [id, draws(id)])));
        expect(some.map(({ id }) => id)).toEqual(CHART_VIEWER_IDS.filter((id) => ids.includes(id)));
        for (const { id, module } of some) expect(module).toEqual(draws(id));
      }),
    );
  });

  it("refuse an id that is no viewer", () => {
    expect(() => chartViewers({ "chart.pie": draws("chart.pie") } as never)).toThrow("There is no chart viewer chart.pie.");
  });

  it("give a line for a date and bars for a text in the proposals, and never the ranges", () => {
    const value = { name: "n", kind: "number", role: "measure" } as const;
    const proposed = (x: { name: string; kind: "time" | "text"; role: "time" | "dimension" }): string[] => proposeCharts({ kind: "query", name: "t" }, [x, value], all).map(({ view }) => view.viewer);
    const day = proposed({ name: "day", kind: "time", role: "time" });
    expect(day).toContain("chart.line");
    expect(day).not.toContain("chart.ranges");
    expect(proposed({ name: "part", kind: "text", role: "dimension" })).toEqual(["chart.bars"]);
  });

  it("come first in a rank for their own shape and words", () => {
    expect(rank(all, { shapes: ["lanes"], words: ["timeline"] })[0]?.id).toBe("chart.lanes");
    expect(rank(all, { words: ["interval"] })[0]?.id).toBe("chart.ranges");
  });
});

describe("the links of a part", () => {
  it("give a safe address, and stored data allows only a path of the site or https", () => {
    for (const bad of ["javascript:alert(1)", "//evil.example", "/\\evil", "data:x", " /a", "java\nscript:x", "", null, 3]) {
      expect(safeHref(bad), String(bad)).toBeUndefined();
      expect(dataHref(bad), String(bad)).toBeUndefined();
    }
    for (const page of ["#needs", "http://example.com/"]) expect([safeHref(page), dataHref(page)]).toEqual([page, undefined]);
    for (const good of ["/a/b/", "HTTPS://example.com/x"]) expect([safeHref(good), dataHref(good)]).toEqual([good, good]);
  });

  it("go to a path of the page or to http, as a browser reads them (property)", async () => {
    const start = fc.constantFrom("", "/", "//", "#", "http://", "https://", "javascript:", "data:", " ", "\t", "/\\", "https:/", "\u0001");
    await fc.assert(
      fc.property(start, fc.string({ unit: "binary-ascii", maxLength: 12 }), (first, rest) => {
        const href = safeHref(first + rest);
        if (href === undefined || !URL.canParse(href, "https://site.example/page")) return;
        const { protocol, host } = new URL(href, "https://site.example/page");
        expect(["http:", "https:"]).toContain(protocol);
        if (/^[/#]/.test(href)) expect(host).toBe("site.example");
      }),
      { numRuns: 2000 },
    );
  });
});
