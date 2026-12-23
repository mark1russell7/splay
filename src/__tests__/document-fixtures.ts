// The fixtures of the shapes of documents. Each fit is a real document of the package that draws it, in the form that the
// package gives it to its component. The misfits have one bad value for each rule of a shape. The package imports none of
// these packages.

/** The bad values of each field of a fit. The path "" is the document. `undefined` removes the field. The error of each one names that field. */
export interface Misfits {
  readonly of: unknown;
  readonly bad: Readonly<Record<string, readonly unknown[]>>;
}

export interface DocumentFixture {
  readonly fit: readonly unknown[];
  readonly misfit: readonly Misfits[];
}

/** A board of `@mark1russell7/board`: the document has a format and a title, and the shape reads its two arrays. */
const BOARD_DOCUMENT = {
  format: "board/1",
  title: "The plan of the week",
  layers: [
    { id: "main", name: "Main" },
    { id: "back", name: "Back", hidden: true, locked: false },
    { id: "spare", name: "Spare" },
  ],
  shapes: [
    { id: "plan", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan", block: "systems/agent" },
    { id: "milk", layer: "main", kind: "note", rect: { x: 240, y: -10, w: 120, h: 120 }, color: "yellow", text: "" },
    { id: "head", layer: "back", kind: "text", at: { x: 0, y: -40 }, size: "title", text: "This week" },
    { id: "link", layer: "main", kind: "arrow", from: { shape: "plan" }, to: { at: { x: 90, y: 90 } }, head: "arrow", text: "first", link: "systems/call" },
    { id: "map", layer: "main", kind: "image", rect: { x: 0, y: 200, w: 320, h: 200 }, file: { $file: "a1".repeat(32), type: "image/png", name: "map.png" } },
  ],
};

/** A room of `@mark1russell7/room-view`. */
const ROOM_RECORD = {
  schema: "room/2",
  name: "Sample room",
  unit: "m",
  height: 2.5,
  wallThickness: 0.15,
  walls: [
    { id: "south", from: [0, 0], to: [6, 0], side: "right" },
    { id: "east", from: [6, 0], to: [6, 3], side: "right" },
    { id: "nook", from: [2.5, 5], to: [2.5, 3.6], thickness: 0.1, height: 2 },
  ],
  openings: [
    { id: "door", wall: "south", kind: "door", offset: 0.6, width: 0.9, height: 2.05 },
    { id: "window-east", wall: "east", kind: "window", offset: 0.8, width: 1.4, sill: 0.9, height: 1.2 },
  ],
  floors: [{ id: "floor", name: "Room", ring: [[0, 0], [6, 0], [6, 3], [0, 3]] }],
};

/** A scene of `@mark1russell7/room-view`, with the layer of an add-on. */
const SCENE_RECORD = {
  schema: "scene/2",
  name: "Sample scene",
  room: ROOM_RECORD,
  objects: [
    { id: "desk", kind: "desk", name: "Desk", size: [1.6, 0.75, 0.74], at: [1.2, 4.55], turn: 90 },
    { id: "display", kind: "display", size: [0.6, 0.2, 0.4], at: [0, 0.2], lift: 0.74, parent: "desk" },
  ],
  layers: { "electrical/1": { circuits: [] } },
};

const SOURCE = { title: "© Example mapmakers", license: "CC0 1.0" };
const feature = (geometry: unknown, more: object = {}): unknown => ({ type: "Feature", properties: null, geometry, ...more });
const RING = [[9.997, 44.9985], [10.003, 44.9985], [10.003, 45.0015], [9.997, 44.9985]];

/** The layers of a map of `@mark1russell7/cartography`. A host can also give the frame of the map beside them. */
const MAP_DOCUMENT = {
  frame: { center: { lat: 45, lon: 10 }, scale: 5000, widthMm: 120, heightMm: 80 },
  layers: [
    {
      id: "park",
      features: [feature({ type: "Polygon", coordinates: [RING] }, { properties: { name: "Park" } })],
      style: { fill: { gray: 0.88, hatch: { angleDegrees: 45, spacingMm: 2, widthMm: 0.2, cross: true } }, stroke: { widthMm: 0.3, gray: 0.2 } },
      source: { ...SOURCE, url: "https://example.com/park", date: "2026-12-01" },
      legend: "Park",
      filter: { geometry: "area" },
      label: { property: "name" },
      simplifyMm: 0.1,
    },
    {
      id: "path",
      features: [feature({ type: "LineString", coordinates: [[9.998, 44.999], [10, 45, 12.5], [10.002, 45.001]] }, { id: 7 })],
      style: { stroke: { widthMm: 0.6, dashMm: [2, 1] } },
      source: SOURCE,
    },
    {
      id: "shelter",
      features: [feature({ type: "Point", coordinates: [10, 45] }, { id: "s1", properties: { name: "Shelter" } })],
      style: { point: { symbol: "triangle", sizeMm: 3, filled: false } },
      source: SOURCE,
      legend: "Shelter",
    },
  ],
};

/** One feature of each other kind of geometry of GeoJSON. */
const ALL_GEOMETRIES = {
  layers: [
    {
      id: "all",
      features: [
        feature({ type: "MultiPoint", coordinates: [[0, 0], [180, 90]] }),
        feature({ type: "MultiLineString", coordinates: [[[0, 0], [1, 1]]] }),
        feature({ type: "MultiPolygon", coordinates: [[RING]] }),
        feature({ type: "GeometryCollection", geometries: [{ type: "Point", coordinates: [-180, -90] }] }),
        feature(null),
      ],
      style: { stroke: { widthMm: 1 } },
      source: SOURCE,
    },
  ],
};

const FEATURE = "layers/0/features";

export const DOCUMENT_FIXTURES: Readonly<Record<string, DocumentFixture>> = {
  board: {
    fit: [BOARD_DOCUMENT, { layers: [{ id: "main", name: "Main" }], shapes: [] }, { layers: [{ id: "main", name: "Main" }], shapes: [{ id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 4, h: 4 } }] }],
    misfit: [
      {
        of: BOARD_DOCUMENT,
        bad: {
          "": [7, []],
          layers: [undefined, 7, []],
          "layers/0": [7],
          "layers/2/id": [undefined, 7, "a b", "main"],
          "layers/0/name": [undefined, 7, ""],
          "layers/1/hidden": ["yes"],
          "layers/1/locked": [1],
          shapes: [undefined, {}],
          "shapes/0": ["box"],
          "shapes/3/id": [undefined, 7, "a/b", "plan"],
          "shapes/0/layer": [undefined, 7, "a b", "nowhere"],
          "shapes/0/kind": [undefined, "circle"],
          "shapes/0/rect": [undefined, [0, 0, 160, 80]],
          "shapes/1/rect": [undefined],
          "shapes/4/rect": [undefined],
          "shapes/4/file": [undefined, "map.png"],
          "shapes/4/file/$file": [undefined, 7, "map.png", "A1".repeat(32)],
          "shapes/4/file/type": [7, ""],
          "shapes/4/file/name": [7, ""],
          "shapes/0/rect/x": [undefined, "0"],
          "shapes/0/rect/y": [undefined, Number.NaN],
          "shapes/0/rect/w": [undefined, "160", 0],
          "shapes/0/rect/h": [undefined, "80", -1],
          "shapes/0/outline": ["star"],
          "shapes/0/text": [7],
          "shapes/0/block": [7, ""],
          "shapes/1/color": ["red"],
          "shapes/2/at": [undefined, 7],
          "shapes/2/at/x": [undefined, "0"],
          "shapes/2/at/y": [undefined, "0"],
          "shapes/2/text": [undefined],
          "shapes/2/size": ["huge"],
          "shapes/3/from": [undefined, "plan"],
          "shapes/3/from/shape": [7, "a b"],
          "shapes/3/from/at": [{ x: 0, y: 0 }],
          "shapes/3/to": [undefined, []],
          "shapes/3/to/at": [undefined, 7],
          "shapes/3/head": ["double"],
          "shapes/3/link": [7, ""],
        },
      },
    ],
  },
  room: {
    fit: [{ scenes: [SCENE_RECORD] }, { scenes: [ROOM_RECORD] }, { scenes: [{ schema: "scene/1", room: { ...ROOM_RECORD, schema: "room/1" } }] }],
    misfit: [
      {
        of: { scenes: [SCENE_RECORD] },
        bad: {
          "": [7, []],
          scenes: [undefined, 7, [], [SCENE_RECORD, SCENE_RECORD]],
          "scenes/0": [7],
          "scenes/0/schema": [undefined, 7, "survey/2", "scene/3"],
          "scenes/0/name": [7],
          "scenes/0/room": [undefined, 7],
          "scenes/0/room/schema": [undefined, 7, "scene/2"],
          "scenes/0/room/name": [7],
          "scenes/0/room/unit": [undefined, "yd"],
          "scenes/0/room/height": [undefined, "2.5"],
          "scenes/0/room/wallThickness": [undefined, "0.15"],
          "scenes/0/room/walls": [undefined, {}],
          "scenes/0/room/walls/0": [7],
          "scenes/0/room/walls/0/id": [undefined, 7, ""],
          "scenes/0/room/walls/0/from": [undefined, { x: 0, y: 0 }, [0], [0, 0, 0]],
          "scenes/0/room/walls/0/from/1": ["0"],
          "scenes/0/room/walls/0/to": [undefined],
          "scenes/0/room/walls/2/thickness": ["0.1"],
          "scenes/0/room/walls/2/height": ["2"],
          "scenes/0/room/walls/0/side": ["top"],
          "scenes/0/room/openings": [{}],
          "scenes/0/room/openings/0": [7],
          "scenes/0/room/openings/0/id": [undefined, 7, ""],
          "scenes/0/room/openings/0/wall": [undefined, 7, ""],
          "scenes/0/room/openings/0/kind": [undefined, "hatch"],
          "scenes/0/room/openings/0/offset": [undefined, "0.6"],
          "scenes/0/room/openings/0/width": [undefined, "0.9"],
          "scenes/0/room/openings/0/height": [undefined, "2.05"],
          "scenes/0/room/openings/1/sill": ["0.9"],
          "scenes/0/room/floors": [{}],
          "scenes/0/room/floors/0": [7],
          "scenes/0/room/floors/0/id": [undefined, 7, ""],
          "scenes/0/room/floors/0/name": [7],
          "scenes/0/room/floors/0/ring": [undefined, 7],
          "scenes/0/objects": [{}],
          "scenes/0/objects/0": [7],
          "scenes/0/objects/0/id": [undefined, 7, ""],
          "scenes/0/objects/0/kind": [undefined, 7, ""],
          "scenes/0/objects/0/name": [7],
          "scenes/0/objects/0/size": [undefined, 7, [1, 2], [1, 2, 3, 4]],
          "scenes/0/objects/0/size/2": ["0.74"],
          "scenes/0/objects/0/at": [undefined],
          "scenes/0/objects/1/lift": ["0.74"],
          "scenes/0/objects/0/turn": ["90"],
          "scenes/0/objects/1/parent": [7, ""],
          "scenes/0/layers": [[]],
          "scenes/0/layers/Electrical": [{}],
        },
      },
      { of: { scenes: [ROOM_RECORD] }, bad: { "scenes/0/walls": [undefined], "scenes/0/unit": ["yd"] } },
    ],
  },
  "geo-map": {
    fit: [MAP_DOCUMENT, ALL_GEOMETRIES, { layers: [] }],
    misfit: [
      {
        of: MAP_DOCUMENT,
        bad: {
          "": [7, []],
          layers: [undefined, 7],
          "layers/0": [7],
          "layers/0/id": [undefined, 7, "The park"],
          "layers/1/id": ["park"],
          [FEATURE]: [undefined, { type: "FeatureCollection", features: [] }],
          [`${FEATURE}/0`]: [7],
          [`${FEATURE}/0/type`]: [undefined, "Point"],
          [`${FEATURE}/0/id`]: [true],
          [`${FEATURE}/0/properties`]: [7],
          [`${FEATURE}/0/geometry`]: [undefined, 7],
          [`${FEATURE}/0/geometry/type`]: [undefined, "Circle"],
          [`${FEATURE}/0/geometry/coordinates`]: [undefined, 7],
          [`${FEATURE}/0/geometry/coordinates/0`]: [7, RING.slice(0, 3)],
          "layers/1/features/0/geometry/coordinates": [undefined, 7, [[0, 0]]],
          "layers/2/features/0/geometry/coordinates": [undefined, { lat: 45, lon: 10 }, [10]],
          // The position of a point with its latitude first: a longitude of 100 in the place of the latitude.
          "layers/2/features/0/geometry/coordinates/1": [100, -91, "45"],
          "layers/2/features/0/geometry/coordinates/0": [181, -181, "10"],
          "layers/1/features/0/geometry/coordinates/1/2": ["12.5"],
          "layers/0/style": [undefined, 7],
          "layers/0/style/stroke": [7],
          "layers/0/style/stroke/widthMm": [undefined, "0.3", 0],
          "layers/0/style/stroke/gray": ["0.2", -0.1, 1.1],
          "layers/1/style/stroke/dashMm": [2],
          "layers/1/style/stroke/dashMm/0": ["2", 0],
          "layers/0/style/fill": [7],
          "layers/0/style/fill/gray": ["0.2", -0.1, 1.1],
          "layers/0/style/fill/hatch": [7],
          "layers/0/style/fill/hatch/angleDegrees": [undefined, "45"],
          "layers/0/style/fill/hatch/spacingMm": [undefined, "2", 0],
          "layers/0/style/fill/hatch/widthMm": [undefined, "0.2", 0],
          "layers/0/style/fill/hatch/cross": ["yes"],
          "layers/2/style/point": [7],
          "layers/2/style/point/symbol": [undefined, "star"],
          "layers/2/style/point/sizeMm": [undefined, "3", 0],
          "layers/2/style/point/filled": ["no"],
          "layers/0/source": [undefined, "OpenStreetMap"],
          "layers/0/source/title": [undefined, 7, ""],
          "layers/0/source/license": [undefined, 7, ""],
          "layers/0/source/url": [7],
          "layers/0/source/date": [2026],
          "layers/0/legend": [7, ""],
          "layers/0/filter": ["area"],
          "layers/0/label": ["name"],
          "layers/0/simplifyMm": ["0.1", 0],
        },
      },
      {
        // A style with nothing to draw: the error names the first of the fields that can give a mark.
        of: { layers: [{ id: "a", features: [], source: SOURCE, style: { stroke: { widthMm: 1 } } }] },
        bad: { "layers/0/style/stroke": [undefined] },
      },
      {
        of: { layers: [{ id: "a", features: [], source: SOURCE, style: { fill: { gray: 1 } } }] },
        bad: { "layers/0/style/fill/gray": [undefined] },
      },
      {
        of: ALL_GEOMETRIES,
        bad: {
          [`${FEATURE}/0/geometry/coordinates`]: [undefined, 7],
          [`${FEATURE}/1/geometry/coordinates`]: [undefined, 7],
          [`${FEATURE}/2/geometry/coordinates`]: [undefined, 7],
          [`${FEATURE}/2/geometry/coordinates/0`]: [7],
          [`${FEATURE}/3/geometry/geometries`]: [undefined, 7],
          [`${FEATURE}/3/geometry/geometries/0/type`]: ["Circle"],
        },
      },
    ],
  },
  page: {
    fit: [
      { pages: [{ title: "The guide", address: "https://example.com/guide?x=1#top" }] },
      { pages: [{ title: "A page of the site", address: "/docs/guide.html" }] },
      { pages: [{ title: "Notes", text: "One line.\nA tag such as <b>bold</b> stays text." }] },
    ],
    misfit: [
      {
        of: { pages: [{ title: "The guide", address: "https://example.com/guide" }] },
        bad: {
          "": [7, []],
          pages: [undefined, 7, [], [{ title: "a", text: "a" }, { title: "b", text: "b" }]],
          "pages/0": ["https://example.com"],
          "pages/0/title": [undefined, 7, ""],
          // An address of a different scheme can run code. The three addresses after it go to a different site in a browser.
          "pages/0/address": [7, "javascript:alert(1)", " javascript:alert(1)", "data:text/html,x", "//example.com", "/\\example.com", "/\t/example.com", "guide.html"],
          "pages/0/text": ["The address and the text."],
        },
      },
      { of: { pages: [{ title: "Notes", text: "One line." }] }, bad: { "pages/0/text": [undefined, 7, ""] } },
    ],
  },
};

/** This function gives the keys of a path. The path "" has no key. */
export const keysOf = (path: string): string[] => (path === "" ? [] : path.split("/"));

/** This function gives a copy of a document with one value at a path. The value `undefined` removes the field. */
export function withValue(document: unknown, path: readonly string[], value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const copy = (Array.isArray(document) ? [...document] : { ...(document as object) }) as Record<string, unknown>;
  if (rest.length === 0 && value === undefined) delete copy[key];
  else copy[key] = withValue(copy[key], rest, value);
  return copy;
}
