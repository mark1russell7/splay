/**
 * The probe of the playground, the layout panel and the API list. The site check of the Pages workflow starts it in a
 * browser at each width, before the deploy. A failed check stops the deploy.
 *
 * The site check reads this TypeScript file directly. It removes the types and the `export` line, and it starts the
 * result as the body of an async function.
 */

// The site check gives these helpers to the probe. Each element of this page is an HTML element.
declare const check: (name: string, ok: unknown, detail?: unknown) => boolean;
declare const until: <T>(fn: () => T | Promise<T>, ms?: number) => Promise<T>;
declare const $: (selector: string) => HTMLElement | null;
declare const $$: (selector: string) => HTMLElement[];
declare const type: (target: string | Element, text: string) => void;
declare const click: (target: string | Element) => void;

const node = (path: string): HTMLElement | undefined => $$("#output .node").find((n) => n.dataset["path"] === path);
const typeAt = (path: string): string | undefined => node(path)?.dataset["type"];
const plain = (): string => $("#plain")?.textContent ?? "";
const stat = (key: string): string | undefined => $("#stats")?.dataset[key];

// The playground: a preset, then JSON that the probe types.
check("the page shows four presets", $$("#presets button").length === 4, $$("#presets button").length);
check("the user record renders an object at $", await until(() => typeAt("$") === "object"), typeAt("$"));
check("$.joined is a date, from {\"$date\": ...}", typeAt("$.joined") === "date" && (node("$.joined")?.textContent ?? "").includes("1843"), node("$.joined")?.textContent);
check("$.tags[1] is a string in an array", typeAt("$.tags") === "array" && typeAt("$.tags[1]") === "string", `${typeAt("$.tags")} ${typeAt("$.tags[1]")}`);

type("#json", '{"a": [1, "two", true, null], "b.c": {"$date": "2026-11-03"}}');
check("typed JSON renders each value with its type", await until(() => typeAt("$.a[3]") === "null"), ["$.a[0]", "$.a[1]", "$.a[2]", "$.a[3]"].map(typeAt).join());
check("dispatch ran 7 times for the typed JSON", stat("calls") === "7", stat("calls"));
check("a key with a dot gets the quoted path $['b.c']", typeAt("$['b.c']") === "date", typeAt("$['b.c']"));
check("the array toggle counts one array", $('#viewers [data-type="array"] .count')?.textContent === "1", $('#viewers [data-type="array"] .count')?.textContent);

click('#viewers [data-type="array"]');
check("with the array viewer off, $.a gets the fallback", await until(() => node("$.a")?.dataset["fallback"] === "true"), node("$.a")?.outerHTML.slice(0, 120));
check("the fallback does not visit the items", node("$.a[0]") === undefined && stat("missed") === "1" && stat("calls") === "3", `${stat("calls")} calls, ${stat("missed")} missed`);
click('#viewers [data-type="array"]');
check("with the array viewer on again, the items come back", await until(() => typeAt("$.a[1]") === "string"), typeAt("$.a[1]"));

const two = node("$.a[1]");
if (two) click(two);
check("a tap on a value shows its type and path", await until(() => $("#inspect-path")?.textContent === "$.a[1]" && $("#inspect-type")?.textContent === "string"), $("#inspect")?.textContent);

// One dispatch, three viewer sets.
click('#renderers [data-renderer="text"]');
check("the plain string viewers render the same data", await until(() => plain().includes('- "two"') && plain().includes("b.c: 2026-11-03")), plain().slice(0, 120));
click('#renderers [data-renderer="component"]');
check("the component viewers give component data", await until(() => plain().includes('"type": "List"') && plain().includes('"path": "$.a[1]"')), plain().slice(0, 120));
click('#renderers [data-renderer="html"]');
check("the HTML viewers come back", await until(() => typeAt("$.a") === "array"), typeAt("$.a"));

click('#presets [data-preset="custom"]');
check("a TYPE_SYMBOL type gets its own viewer", await until(() => typeAt("$.total") === "money" && (node("$.total")?.textContent ?? "").includes("129.50")), node("$.total")?.textContent);
check("the color viewer shows a swatch", typeAt("$.brand") === "color" && node("$.brand")?.querySelector(".swatch") !== null, typeAt("$.brand"));

type("#json", "{");
check("invalid JSON shows an error and dims the output", await until(() => $("#json-status")?.dataset["state"] === "error" && $("#output")?.classList.contains("stale")), $("#json-status")?.textContent);
click('#presets [data-preset="tree"]');
check("a preset clears the error", await until(() => $("#json-status")?.dataset["state"] === "ok" && typeAt("$.children[1].children[0].label") === "string"), $("#json-status")?.textContent);

// The layout panel.
const width = (): number => Number(($("#lay-w") as HTMLInputElement | null)?.value ?? 0);
const boxes = (): HTMLElement[] => $$("#lay-boxes .box");
click('#lay-kind [data-kind="grid"]');
check("gridLayout draws one box for each item", await until(() => boxes().length === Number(($("#lay-n") as HTMLInputElement | null)?.value)), boxes().length);
type("#lay-w", "240");
check(
  "a new width gives boxes of width / columns",
  await until(() => Math.abs(Number(boxes()[0]?.dataset["width"]) - width() / 4) < 0.01),
  `${boxes()[0]?.dataset["width"]} for ${width()}`,
);
check("the code line shows the call", ($("#lay-code")?.textContent ?? "").startsWith(`gridLayout({ width: ${width()},`), $("#lay-code")?.textContent);
click('#lay-kind [data-kind="split"]');
check(
  "splitLayout gives two boxes, 30 % and 70 %",
  await until(() => boxes().length === 2 && Math.abs(Number(boxes()[0]?.dataset["width"]) - width() * 0.3) < 0.01),
  boxes().map((b) => b.dataset["width"]).join(),
);

// The shapes panel.
const shapeState = (): string | undefined => $("#shape-status")?.dataset["state"];
const shapeViewer = (): string | undefined => $("#shape-out")?.dataset["viewer"];
check("the shapes panel shows eighteen shapes", $$("#shape-kind button").length === 18, $$("#shape-kind button").length);
check("the time series passes, and the line viewer draws two series", await until(() => shapeState() === "ok" && $$("#shape-out polyline").length === 2), $("#shape-status")?.textContent);
click('#shape-kind [data-shape="categories"]');
check("categories get bars first, then the table", await until(() => shapeViewer() === "bars" && $$("#shape-viewers button").map((b) => b.dataset["viewer"]).join() === "bars,table"), $$("#shape-viewers button").map((b) => b.dataset["viewer"]).join());
type("#shape-json", '{"items": [{"name": "a", "value": 1}, {"name": "b", "value": "2"}]}');
check("a bad value names its path", await until(() => shapeState() === "error" && ($("#shape-status")?.textContent ?? "").startsWith("$.items[1].value: expected number")), $("#shape-status")?.textContent);
check("an error dims the drawing", $("#shape-out")?.classList.contains("stale") === true);
click('#shape-kind [data-shape="graph"]');
check("a graph has only the table, which accepts each shape", await until(() => shapeState() === "ok" && shapeViewer() === "table" && $$("#shape-out table").length === 2), shapeViewer());
click('#shape-kind [data-shape="figures"]');
check("figures get tiles first, then the table", await until(() => shapeViewer() === "tiles" && $$("#shape-out .tile").length === 3), shapeViewer());

// A drawing fits when no element of it goes past the right edge of its box. The text is empty for a drawing that fits.
const past = (outer: string): string => {
  const edge = ($(outer)?.getBoundingClientRect().right ?? 0) + 1;
  const wide = $$(`${outer} *`).find((e) => e.getBoundingClientRect().right > edge);
  return wide === undefined ? "" : `${wide.className || wide.tagName} goes ${Math.round(wide.getBoundingClientRect().right - edge)} px past ${outer}`;
};

// The layout of each new drawing, as numbers. The site check takes its screenshots before the probe, so no screenshot
// shows these drawings. The detail of each check keeps the numbers in the report.
const box = (e: Element): DOMRect => e.getBoundingClientRect();
const columnsOf = (selector: string): number => new Set($$(selector).map((e) => Math.round(box(e).left))).size;
const overlaps = (selector: string): boolean => {
  const boxes = $$(selector).map(box);
  return boxes.some((p, i) => boxes.some((q, j) => j > i && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1));
};
const sizeOf = (selector: string): string => {
  const first = $(selector);
  return first === null ? "no box" : `${Math.round(box(first).width)} x ${Math.round(box(first).height)} px`;
};
const markOf = (tone: string): CSSStyleDeclaration | undefined => {
  const e = $(`#shape-out .tone[data-tone="${tone}"]`);
  return e === null ? undefined : getComputedStyle(e, "::before");
};
const borderOf = (selector: string): string => {
  const e = $(selector);
  return e === null ? "no box" : getComputedStyle(e).borderTopColor;
};
const drawings = [
  {
    shape: "figures",
    viewer: "tiles",
    mark: ".tile",
    name: "the tiles do not overlap, and the two tones have marks of two forms",
    layout: (): { ok: boolean; detail: string } => {
      const good = markOf("good");
      const bad = markOf("bad");
      const marks = good !== undefined && bad !== undefined && parseFloat(good.width) > 0 && parseFloat(bad.width) > 0 && good.borderTopLeftRadius !== bad.borderTopLeftRadius && good.backgroundColor !== bad.backgroundColor;
      const detail = `${$$("#shape-out .tile").length} tiles in ${columnsOf("#shape-out .tile")} columns, the first ${sizeOf("#shape-out .tile")}, marks ${good?.borderTopLeftRadius} ${good?.backgroundColor} and ${bad?.borderTopLeftRadius} ${bad?.backgroundColor}`;
      return { ok: marks && !overlaps("#shape-out .tile"), detail };
    },
  },
  {
    shape: "sequence",
    viewer: "steps",
    mark: "li",
    name: "the rows of the steps are in order, and they share their columns",
    layout: (): { ok: boolean; detail: string } => {
      const tops = $$("#shape-out li").map((e) => box(e).top);
      const inOrder = tops.every((top, i) => i === 0 || top > tops[i - 1]!);
      const shared = columnsOf("#shape-out .at") === 1 && columnsOf("#shape-out .step-title") === 1 && columnsOf("#shape-out .state") === 1;
      const lefts = [".at", ".step-title", ".state"].map((part) => Math.round(box($(`#shape-out ${part}`) ?? document.body).left));
      return { ok: inOrder && shared && !overlaps("#shape-out li span"), detail: `${tops.length} rows, the list ${sizeOf("#shape-out ol")}, the columns start at x ${lefts.join(", ")}` };
    },
  },
  {
    shape: "options",
    viewer: "cards",
    mark: ".option",
    name: "the cards do not overlap, and only the recommended card has the accent border",
    layout: (): { ok: boolean; detail: string } => {
      const picked = borderOf('#shape-out .option[data-recommended="true"]');
      const other = borderOf("#shape-out .option:not([data-recommended])");
      const label = $$("#shape-out .pick");
      const ok = !overlaps("#shape-out .option") && picked !== other && label.length === 1 && box(label[0]!).height > 0;
      return { ok, detail: `${$$("#shape-out .option").length} cards in ${columnsOf("#shape-out .option")} columns, the first ${sizeOf("#shape-out .option")}, borders ${picked} and ${other}` };
    },
  },
  {
    shape: "text",
    viewer: "prose",
    mark: ".shape-text",
    name: "the text has a box with lines",
    layout: (): { ok: boolean; detail: string } => {
      const text = $("#shape-out .shape-text");
      return { ok: text !== null && box(text).width > 0 && box(text).height > 0, detail: sizeOf("#shape-out .shape-text") };
    },
  },
];
for (const { shape, viewer, mark, name, layout } of drawings) {
  click(`#shape-kind [data-shape="${shape}"]`);
  const drawn = await until(() => shapeState() === "ok" && shapeViewer() === viewer && $$(`#shape-out ${mark}`).length > 0);
  check(`the ${viewer} of the shape ${shape} fit the width of the page`, drawn && past("#shape-out") === "", `${shapeViewer()}: ${past("#shape-out")}`);
  const read = layout();
  check(name, read.ok, read.detail);
}

// The documents have no picture here, so the panel shows their text tables. A wide table scrolls in its box.
const documents: readonly [string, string][] = [["board", "Shapes (4)"], ["room", "Objects (1),Walls (4),Openings (2)"], ["geo-map", "Features (2),Sources (2)"], ["page", "Page (1)"]];
for (const [shape, tables] of documents) {
  click(`#shape-kind [data-shape="${shape}"]`);
  const captions = (): string => $$("#shape-out caption").map((c) => c.textContent).join();
  check(`the shape ${shape} draws its text tables`, await until(() => shapeState() === "ok" && shapeViewer() === "table" && captions() === tables), `${captions()}: ${$("#shape-status")?.textContent}`);
  check(`the tables of the shape ${shape} do not make the page wider`, document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} of ${innerWidth} px`);
}

// The bindings panel. The source is a list of five rows in memory.
const bindState = (): string | undefined => $("#bind-status")?.dataset["state"];
const bindText = (): string => $("#bind-status")?.textContent ?? "";
const bindViewers = (): string => $$("#bind-out figure").map((f) => f.dataset["viewer"]).join();
const bindRows = (): number => $$('#bind-out figure[data-viewer="table"] tr').length - 1;
const proposed = (): string[] => $$("#bind-proposals button").map((b) => b.dataset["shape"] ?? "");
check("the fields of the source get proposals, the time series first", proposed().length >= 5 && proposed()[0] === "time-series" && proposed().at(-1) === "table", proposed().join());
check("the first proposal draws in each viewer of its shape", await until(() => bindState() === "ok" && bindViewers() === "line,table" && $$("#bind-out polyline").length === 1 && bindRows() === 5), `${bindViewers()}: ${bindText()}`);
click("#bind-add");
check("a new row of the source draws at once", await until(() => bindRows() === 6 && ($("#bind-count")?.textContent ?? "") === "6 rows"), `${bindRows()} rows, ${$("#bind-count")?.textContent}`);
click('#bind-proposals [data-shape="figures"]');
check("a second binding puts the same rows into six tiles", await until(() => bindState() === "ok" && bindViewers() === "tiles,table" && $$("#bind-out .tile").length === 6), `${bindViewers()}: ${bindText()}`);
check("the six tiles fit the width of the page", past('#bind-out [data-viewer="tiles"]') === "" && !overlaps("#bind-out .tile"), past('#bind-out [data-viewer="tiles"]') || `${columnsOf("#bind-out .tile")} columns, the first ${sizeOf("#bind-out .tile")}`);
click("#bind-add");
check("a seventh row does not fit the figures, and the check names the part", await until(() => bindState() === "error" && bindText().startsWith("$.figures: expected array of 1 to 6 rows (it has 7)")), bindText());
check("a mismatch dims the drawings", $("#bind-out")?.classList.contains("stale") === true);
click("#bind-reset");
click('#bind-proposals [data-shape="time-series"]');
click("#bind-bad");
check("a bad row names its path and its source field", await until(() => bindState() === "error" && bindText().startsWith('$.points[5].value (source field "visits"): expected number, found string')), bindText());
type("#bind-json", '{"source": {"kind": "list", "name": "visits"}, "shape": "categories", "map": {"items": {"fields": {"name": "weekday"}}}}');
check("a binding with no map of a required field names the path in the binding", await until(() => bindState() === "error" && bindText().startsWith("binding $.map.items.fields.value:")), bindText());
click("#bind-reset");
click('#bind-proposals [data-shape="time-series"]');
check("after the reset, the binding draws five rows again", await until(() => bindState() === "ok" && bindRows() === 5), bindText());

// The filter step of the binding reads the page state. The field `least` starts with the value null.
click("#bind-step");
check("the filter step with no value in the page state keeps each row", await until(() => ($("#bind-json") as HTMLTextAreaElement | null)?.value.includes('"query/1"') === true && bindState() === "ok" && bindRows() === 5), bindText());
click('#bind-least [data-least="130"]');
check("a value in the page state filters the rows", await until(() => bindState() === "ok" && bindRows() === 3), `${bindRows()} rows: ${bindText()}`);
click("#bind-step");
check("without the step, the binding draws each row", await until(() => bindState() === "ok" && bindRows() === 5), bindText());

// The sounds panel. The browser renders each sound in an OfflineAudioContext.
const soundButtons = (): HTMLElement[] => $$("#sounds-events button");
const peaks = (key: string): number[] => soundButtons().map((b) => Number(b.dataset[key] ?? "NaN"));
check("each event has a sound with a signal", await until(() => soundButtons().length === 14 && peaks("peak").every((p) => p > 0.05), 15_000), soundButtons().map((b) => `${b.dataset["sound"]} ${b.dataset["peak"]}`).join());
check("a mute of the sounds gives no signal", peaks("offPeak").every((p) => p === 0), peaks("offPeak").join());
click('#sounds-events [data-sound="send"]');
check("the sounds are off until the visitor turns them on", await until(() => $("#sounds-note")?.dataset["outcome"] === "off"), $("#sounds-note")?.textContent);
type("#sounds-move", "120");
check("a move of nine boxes gives a snap for each one, and at most eight in one frame", await until(() => $("#sounds-stage")?.dataset["snaps"] === "8"), $("#sounds-stage")?.dataset["snaps"]);

// The frame panel. The browser runs the script of the frame with an opaque origin.
const stage = (key: string): string | undefined => $("#frame-stage")?.dataset[key];
const frameHeight = (): number => $("#frame-stage iframe")?.getBoundingClientRect().height ?? 0;
check("the script in the frame cannot read the page, its address, its storage or its cookies", await until(() => stage("reach") === "refused", 15_000), stage("reach"));
check("the frame draws the data of the page", await until(() => stage("drawn") === "3"), stage("drawn"));
check("the page answers a request of the frame", await until(() => stage("told") === "The page says 6"), stage("told"));
const low = frameHeight();
type("#frame-rows", "12");
check("the frame grows with its content", await until(() => stage("drawn") === "12" && frameHeight() > low + 150), `${low} to ${frameHeight()}`);

// The API list and the sample.
const outputs = (): HTMLElement[] => $$("#api-rows output");
check("each API example shows its live result", await until(() => outputs().length >= 12 && outputs().every((o) => o.textContent !== "…" && !(o.textContent ?? "").startsWith("Error"))), outputs().map((o) => o.textContent).join(" | "));
check("resolve gives 42", outputs().some((o) => o.textContent === "42"));
check("the sample shows the real output", ($("#sample")?.textContent ?? "").includes('//   - "engines"'), $("#sample")?.textContent);
check("the package row shows the version", /^\d+\.\d+\.\d+/.test($(".package .version")?.textContent ?? ""), $(".package .version")?.textContent);

export {};
