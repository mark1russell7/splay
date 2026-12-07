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
};
