// One sample of data for each shape of splay. The site test checks that each sample passes its shape.

const week = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];

export const SHAPE_SAMPLES: Readonly<Record<string, unknown>> = {
  "time-series": {
    points: [
      ...week.map((day, i) => ({ time: `${day}T12:00:00Z`, value: [12, 15, 14, 19, 23, 21, 26][i], series: "requests" })),
      ...week.map((day, i) => ({ time: `${day}T12:00:00Z`, value: [8, 7, 9, 8, 11, 10, 9][i], series: "errors" })),
    ],
  },
  categories: {
    items: [
      { name: "apples", value: 42 },
      { name: "pears", value: 17 },
      { name: "plums", value: 29 },
      { name: "figs", value: 8 },
    ],
  },
  distribution: { values: [3.1, 4.2, 4.4, 4.9, 5.0, 5.1, 5.3, 5.6, 5.8, 6.0, 6.1, 6.7, 7.2, 7.9, 9.4].map((value) => ({ value })) },
  graph: {
    nodes: [{ id: "web", label: "Web app" }, { id: "api", label: "API" }, { id: "db", label: "Database" }, { id: "queue" }],
    edges: [
      { source: "web", target: "api", weight: 3 },
      { source: "api", target: "db", weight: 2 },
      { source: "api", target: "queue" },
    ],
  },
  tree: {
    nodes: [
      { id: "src", label: "src" },
      { id: "core", parent: "src", label: "core", value: 120 },
      { id: "infer", parent: "core", label: "infer.ts", value: 40 },
      { id: "dispatch", parent: "core", label: "dispatch.ts", value: 80 },
      { id: "shapes", parent: "src", label: "shapes.ts", value: 300 },
    ],
  },
  table: { rows: [{ package: "splay", version: "0.2", dependencies: 0 }, { package: "optional", version: "1.6", dependencies: 0 }] },
  lanes: {
    spans: [
      { lane: "build", start: "2026-12-01T09:00:00Z", end: "2026-12-01T09:20:00Z", label: "Build 1" },
      { lane: "test", start: "2026-12-01T09:20:00Z", end: "2026-12-01T09:50:00Z", label: "Tests" },
      { lane: "build", start: "2026-12-01T09:50:00Z", end: "2026-12-01T10:05:00Z", label: "Build 2" },
      { lane: "deploy", start: "2026-12-01T10:05:00Z", end: "2026-12-01T10:15:00Z", label: "Deploy" },
    ],
  },
  flow: {
    links: [
      { source: "income", target: "rent", amount: 1500 },
      { source: "income", target: "food", amount: 600 },
      { source: "income", target: "savings", amount: 400 },
    ],
  },
  matrix: {
    cells: ["Mon", "Tue", "Wed"].flatMap((row, r) => ["9h", "12h", "15h", "18h"].map((column, c) => ({ row, column, value: ((r + 1) * (c + 2) * 7) % 23 }))),
  },
  places: {
    places: [
      { point: { lat: 40.7128, lon: -74.006 }, value: 8.3, label: "New York" },
      { point: { lat: 51.5072, lon: -0.1276 }, value: 9.0, label: "London" },
      { point: { lat: -33.8688, lon: 151.2093 }, value: 5.3, label: "Sydney" },
    ],
  },
  sequence: {
    items: [
      { at: 1, title: "A viewer declares the shapes that it accepts", state: "done" },
      { at: 2, title: "A binding maps a source to a shape", state: "done" },
      { at: 3, title: "The check reads each row", state: "now" },
      { at: 4, title: "Each viewer of the shape draws the rows", state: "next" },
    ],
  },
  figures: {
    figures: [
      { label: "Median build", value: 4.2, unit: "min", lo: 3.8, hi: 5.1, tone: "good" },
      { label: "Failed runs", value: 3, tone: "bad" },
      { label: "Tests", value: 1284 },
    ],
  },
  options: {
    options: [
      { id: "small", title: "Small", summary: "One worker. A job waits at the peak of the day." },
      { id: "medium", title: "Medium", summary: "Two workers. They hold the peak of a usual day." },
      { id: "large", title: "Large", summary: "Four workers. Two of them have no work on most days." },
    ],
    measures: [
      { option: "small", name: "cost", value: 20, unit: "USD each month" },
      { option: "small", name: "wait", value: 9, unit: "min", lo: 4, hi: 21 },
      { option: "medium", name: "cost", value: 40, unit: "USD each month" },
      { option: "medium", name: "wait", value: 2, unit: "min", lo: 1, hi: 5 },
      { option: "large", name: "cost", value: 80, unit: "USD each month" },
      { option: "large", name: "wait", value: 1, unit: "min", lo: 1, hi: 2 },
    ],
    recommended: [{ option: "medium" }],
  },
  text: { text: [{ text: "A viewer shows this text as text.\nA tag such as <b>bold</b> stays text." }] },
  board: {
    layers: [{ id: "main", name: "Main" }, { id: "notes", name: "Notes" }],
    shapes: [
      { id: "plan", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan" },
      { id: "build", layer: "main", kind: "box", rect: { x: 260, y: 0, w: 160, h: 80 }, text: "Build" },
      { id: "next", layer: "main", kind: "arrow", from: { shape: "plan" }, to: { shape: "build" }, text: "then" },
      { id: "ask", layer: "notes", kind: "note", rect: { x: 0, y: 120, w: 120, h: 120 }, color: "yellow", text: "Ask for the date" },
    ],
  },
  room: {
    scenes: [
      {
        schema: "scene/2",
        room: {
          schema: "room/2",
          unit: "m",
          height: 2.5,
          wallThickness: 0.15,
          walls: [
            { id: "south", from: [0, 0], to: [4, 0], side: "right" },
            { id: "east", from: [4, 0], to: [4, 3], side: "right" },
            { id: "north", from: [4, 3], to: [0, 3], side: "right" },
            { id: "west", from: [0, 3], to: [0, 0], side: "right" },
          ],
          openings: [
            { id: "door", wall: "south", kind: "door", offset: 0.6, width: 0.9, height: 2.05 },
            { id: "window", wall: "east", kind: "window", offset: 0.8, width: 1.4, sill: 0.9, height: 1.2 },
          ],
        },
        objects: [{ id: "desk", kind: "desk", name: "Desk", size: [1.6, 0.75, 0.74], at: [2, 2.6] }],
      },
    ],
  },
  "geo-map": {
    layers: [
      {
        id: "park",
        features: [{ type: "Feature", properties: { name: "Park" }, geometry: { type: "Polygon", coordinates: [[[9.997, 44.9985], [10.003, 44.9985], [10.003, 45.0015], [9.997, 44.9985]]] } }],
        style: { fill: { gray: 0.88 }, stroke: { widthMm: 0.3 } },
        source: { title: "Sample data", license: "CC0 1.0" },
        legend: "Park",
      },
      {
        id: "gate",
        features: [{ type: "Feature", properties: { name: "North gate" }, geometry: { type: "Point", coordinates: [10, 45] } }],
        style: { point: { symbol: "triangle", sizeMm: 3 } },
        source: { title: "Sample data", license: "CC0 1.0" },
      },
    ],
  },
  page: { pages: [{ title: "The splay repository", address: "https://github.com/mark1russell7/splay" }] },
};
