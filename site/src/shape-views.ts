// The viewers of the shapes demo. Each viewer declares the shapes that it accepts, and gives HTML for checked data.
// The text of each value goes through `esc`, so data cannot add markup.
import type { Shape, ShapeData, ShapeRow, ViewerDeclaration } from "@mark1russell7/splay/shapes";

export interface ShapeView extends ViewerDeclaration {
  /** This function gives the HTML of the data of the shape `shape`, for a box of the width `width`. */
  readonly render: (data: ShapeData, width: number, shape: Shape) => string;
}

export const esc = (value: unknown): string =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const num = (row: ShapeRow, key: string): number => row[key] as number;
const rowsOf = (data: ShapeData, part: string): readonly ShapeRow[] => data[part] ?? [];
const fmt = (n: number): string => (Math.abs(n) >= 1000 || Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2));
const day = (ms: number): string => new Date(ms).toISOString().slice(5, 10);
const empty = '<p class="shape-empty">No rows.</p>';

/** This function gives the smallest and the largest value, with a span that is never zero. */
function extent(values: readonly number[]): [number, number] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return lo === hi ? [lo - 1, hi + 1] : [lo, hi];
}

const svg = (width: number, height: number, body: string, label: string): string =>
  `<svg class="shape-svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${esc(label)}">${body}</svg>`;

const bars: ShapeView = {
  id: "bars",
  title: "Bars",
  accepts: ["categories"],
  render(data, width) {
    const items = rowsOf(data, "items");
    if (items.length === 0) return empty;
    const max = Math.max(0, ...items.map((r) => num(r, "value")));
    const min = Math.min(0, ...items.map((r) => num(r, "value")));
    const label = 96;
    const plot = width - label - 56;
    const zero = label + (plot * -min) / (max - min || 1);
    const body = items
      .map((r, i) => {
        const v = num(r, "value");
        const x = label + (plot * (Math.min(v, 0) - min)) / (max - min || 1);
        const w = (plot * Math.abs(v)) / (max - min || 1);
        const y = i * 28 + 4;
        return `<text x="${label - 8}" y="${y + 15}" text-anchor="end" class="axis">${esc(r["name"])}</text><rect class="sm" data-value="${v}" x="${x}" y="${y}" width="${Math.max(w, 1)}" height="20" rx="3"/><text x="${x + w + 6}" y="${y + 15}" class="val">${fmt(v)}</text>`;
      })
      .join("");
    return svg(width, items.length * 28 + 8, `<line class="zero" x1="${zero}" x2="${zero}" y1="0" y2="${items.length * 28 + 8}"/>${body}`, "Bars, one for each category");
  },
};

const histogram: ShapeView = {
  id: "histogram",
  title: "Histogram",
  accepts: ["distribution"],
  render(data, width) {
    const values = rowsOf(data, "values").map((r) => num(r, "value"));
    if (values.length === 0) return empty;
    const [lo, hi] = extent(values);
    const bins = Math.min(12, Math.max(3, Math.ceil(Math.sqrt(values.length))));
    const counts = Array.from({ length: bins }, () => 0);
    for (const v of values) counts[Math.min(bins - 1, Math.floor(((v - lo) / (hi - lo)) * bins))]!++;
    const top = Math.max(...counts);
    const h = 160;
    const w = (width - 16) / bins;
    const body = counts
      .map((c, i) => `<rect class="sm" data-count="${c}" x="${8 + i * w + 1}" y="${h - (c / top) * (h - 20)}" width="${w - 2}" height="${(c / top) * (h - 20)}" rx="2"/>`)
      .join("");
    return svg(width, h + 20, `${body}<text x="8" y="${h + 16}" class="axis">${fmt(lo)}</text><text x="${width - 8}" y="${h + 16}" text-anchor="end" class="axis">${fmt(hi)}</text>`, `Histogram of ${values.length} values in ${bins} bins`);
  },
};

const line: ShapeView = {
  id: "line",
  title: "Line",
  accepts: ["time-series"],
  render(data, width) {
    const points = rowsOf(data, "points");
    if (points.length === 0) return empty;
    const [t0, t1] = extent(points.map((r) => num(r, "time")));
    const [v0, v1] = extent(points.map((r) => num(r, "value")));
    const h = 180;
    const x = (t: number): number => 12 + ((t - t0) / (t1 - t0)) * (width - 24);
    const y = (v: number): number => h - 8 - ((v - v0) / (v1 - v0)) * (h - 24);
    const series = new Map<string, ShapeRow[]>();
    for (const p of points) {
      const key = String(p["series"] ?? "");
      series.set(key, [...(series.get(key) ?? []), p]);
    }
    const body = [...series]
      .map(([name, rows], i) => {
        const sorted = [...rows].sort((a, b) => num(a, "time") - num(b, "time"));
        const path = sorted.map((r) => `${x(num(r, "time")).toFixed(1)},${y(num(r, "value")).toFixed(1)}`).join(" ");
        const last = sorted.at(-1)!;
        return `<polyline class="series s${i % 4}" data-series="${esc(name)}" points="${path}"/><text x="${x(num(last, "time"))}" y="${y(num(last, "value")) - 6}" text-anchor="end" class="val">${esc(name)}</text>`;
      })
      .join("");
    return svg(width, h + 18, `${body}<text x="12" y="${h + 14}" class="axis">${day(t0)}</text><text x="${width - 12}" y="${h + 14}" text-anchor="end" class="axis">${day(t1)}</text>`, `Line chart of ${series.size} series`);
  },
};

const lanes: ShapeView = {
  id: "lanes",
  title: "Lanes",
  accepts: ["lanes"],
  render(data, width) {
    const spans = rowsOf(data, "spans");
    if (spans.length === 0) return empty;
    const names = [...new Set(spans.map((s) => String(s["lane"])))];
    const [t0, t1] = extent(spans.flatMap((s) => [num(s, "start"), num(s, "end")]));
    const label = 80;
    const x = (t: number): number => label + ((t - t0) / (t1 - t0)) * (width - label - 12);
    const body = spans
      .map((s) => {
        const yy = names.indexOf(String(s["lane"])) * 30 + 4;
        const x0 = x(num(s, "start"));
        return `<rect class="sm" x="${x0}" y="${yy}" width="${Math.max(x(num(s, "end")) - x0, 2)}" height="22" rx="3"><title>${esc(s["label"] ?? s["lane"])}</title></rect>`;
      })
      .join("");
    const heads = names.map((n, i) => `<text x="${label - 8}" y="${i * 30 + 19}" text-anchor="end" class="axis">${esc(n)}</text>`).join("");
    return svg(width, names.length * 30 + 24, `${heads}${body}<text x="${label}" y="${names.length * 30 + 18}" class="axis">${day(t0)}</text><text x="${width - 12}" y="${names.length * 30 + 18}" text-anchor="end" class="axis">${day(t1)}</text>`, `Lanes chart of ${spans.length} spans`);
  },
};

const outline: ShapeView = {
  id: "outline",
  title: "Outline",
  accepts: ["tree"],
  render(data) {
    const nodes = rowsOf(data, "nodes");
    const kids = new Map<unknown, ShapeRow[]>();
    for (const n of nodes) kids.set(n["parent"], [...(kids.get(n["parent"]) ?? []), n]);
    const walk = (parent: unknown): string => {
      const list = kids.get(parent);
      if (list === undefined) return "";
      return `<ul>${list.map((n) => `<li><span class="node-label">${esc(n["label"] ?? n["id"])}</span>${n["value"] === undefined ? "" : ` <span class="val">${fmt(n["value"] as number)}</span>`}${walk(n["id"])}</li>`).join("")}</ul>`;
    };
    return nodes.length === 0 ? empty : `<div class="shape-outline">${walk(undefined)}</div>`;
  },
};

const heat: ShapeView = {
  id: "heat",
  title: "Heat grid",
  accepts: ["matrix"],
  render(data) {
    const cells = rowsOf(data, "cells");
    if (cells.length === 0) return empty;
    const rows = [...new Set(cells.map((c) => String(c["row"])))];
    const cols = [...new Set(cells.map((c) => String(c["column"])))];
    const [lo, hi] = extent(cells.map((c) => num(c, "value")));
    const at = new Map(cells.map((c) => [`${String(c["row"])}\u0000${String(c["column"])}`, num(c, "value")]));
    const head = `<tr><th></th>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>`;
    const body = rows
      .map((r) => `<tr><th>${esc(r)}</th>${cols.map((c) => {
        const v = at.get(`${r}\u0000${c}`);
        return v === undefined ? "<td></td>" : `<td style="--t:${((v - lo) / (hi - lo)).toFixed(3)}">${fmt(v)}</td>`;
      }).join("")}</tr>`)
      .join("");
    return `<table class="shape-heat">${head}${body}</table>`;
  },
};

const cell = (value: unknown): string => {
  if (value !== null && typeof value === "object" && "lat" in value && "lon" in value) return `${fmt((value as { lat: number }).lat)}, ${fmt((value as { lon: number }).lon)}`;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const table: ShapeView = {
  id: "table",
  title: "Table",
  accepts: ["*"],
  render(data, _width, shape) {
    const times = new Set(shape.parts.flatMap((p) => p.fields.filter((f) => f.kind === "time").map((f) => `${p.name}.${f.name}`)));
    const parts = Object.entries(data);
    return parts
      .map(([part, rows]) => {
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const head = `<tr>${keys.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>`;
        const body = rows.map((r) => `<tr>${keys.map((k) => `<td>${r[k] === undefined ? "" : esc(times.has(`${part}.${k}`) ? new Date(r[k] as number).toISOString().replace(":00.000Z", "Z") : cell(r[k]))}</td>`).join("")}</tr>`).join("");
        return `<table class="shape-table"><caption>${esc(part)} (${rows.length})</caption>${head}${body}</table>`;
      })
      .join("");
  },
};

/** This function gives the interval of a row as text: `3.8 to 5.1`, `from 3.8` or `up to 5.1`. */
const range = (row: ShapeRow): string => {
  const lo = row["lo"] as number | undefined;
  const hi = row["hi"] as number | undefined;
  if (lo === undefined && hi === undefined) return "";
  return `<span class="range">${lo === undefined ? `up to ${fmt(hi!)}` : hi === undefined ? `from ${fmt(lo)}` : `${fmt(lo)} to ${fmt(hi)}`}</span>`;
};

const amount = (row: ShapeRow): string => `<span class="num">${fmt(num(row, "value"))}</span>${row["unit"] === undefined ? "" : ` <span class="unit">${esc(row["unit"])}</span>`}`;

/** This function gives an optional text of a row in a `span` of the class `name`. The class is not from the data. */
const tag = (name: string, value: unknown): string => (value === undefined ? "" : `<span class="${name}">${esc(value)}</span>`);

const tiles: ShapeView = {
  id: "tiles",
  title: "Tiles",
  accepts: ["figures"],
  render(data) {
    const figures = rowsOf(data, "figures");
    if (figures.length === 0) return empty;
    // The tone is text in the tile. The mark beside it has a color only for the tones that the style knows.
    return `<div class="shape-tiles">${figures.map((r) => `<div class="tile"><span class="tile-label">${esc(r["label"])}</span><span class="tile-value">${amount(r)}</span>${range(r)}${r["tone"] === undefined ? "" : `<span class="tone" data-tone="${esc(r["tone"])}">${esc(r["tone"])}</span>`}</div>`).join("")}</div>`;
  },
};

const steps: ShapeView = {
  id: "steps",
  title: "Steps",
  accepts: ["sequence"],
  render(data) {
    const items = rowsOf(data, "items");
    if (items.length === 0) return empty;
    return `<div class="shape-steps"><ol>${items.map((r) => `<li>${tag("at", r["at"])}<span class="step-title">${esc(r["title"])}</span>${tag("state", r["state"])}</li>`).join("")}</ol></div>`;
  },
};

const cards: ShapeView = {
  id: "cards",
  title: "Cards",
  accepts: ["options"],
  render(data) {
    const options = rowsOf(data, "options");
    if (options.length === 0) return empty;
    const pick = rowsOf(data, "recommended")[0]?.["option"];
    const measures = rowsOf(data, "measures");
    const body = options.map((o) => {
      const own = measures.filter((m) => m["option"] === o["id"]);
      const list = own.length === 0 ? "" : `<dl>${own.map((m) => `<div><dt>${esc(m["name"])}</dt><dd>${amount(m)}${range(m)}</dd></div>`).join("")}</dl>`;
      const picked = pick !== undefined && o["id"] === pick;
      return `<div class="option"${picked ? ' data-recommended="true"' : ""}><span class="option-title">${esc(o["title"])}</span>${picked ? '<span class="pick">Recommended</span>' : ""}${o["summary"] === undefined ? "" : `<p>${esc(o["summary"])}</p>`}${list}</div>`;
    });
    return `<div class="shape-cards">${body.join("")}</div>`;
  },
};

const prose: ShapeView = {
  id: "prose",
  title: "Text",
  accepts: ["text"],
  render(data) {
    const row = rowsOf(data, "text")[0];
    return row === undefined ? empty : `<div class="shape-text">${esc(row["text"])}</div>`;
  },
};

/** The viewers of the demo, in the order of the buttons. The table accepts each shape, so it is the last one. */
export const SHAPE_VIEWS: readonly ShapeView[] = [line, bars, histogram, lanes, outline, heat, tiles, steps, cards, prose, table];
