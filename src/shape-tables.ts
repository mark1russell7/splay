/**
 * The text tables of the data of a shape. A host shows them to a person who does not see the picture, and in the place
 * of a viewer that fails. This module is a part of the entry `/shapes`.
 */

import { fieldOf, kindOf } from "@mark1russell7/optional/read";
import { BOARD, GEO_MAP, PAGE, ROOM } from "./document-shapes.js";
import { firstNonJson } from "./fields.js";
import type { FieldKind, Shape, ShapeData, ShapePart, ShapeRow } from "./shapes.js";

/** A table of texts: one text for each column in each row. */
export interface ShapeTable {
  /** The name of the table. */
  readonly caption: string;
  /** The name of each column. */
  readonly head: readonly string[];
  /** The cells of each row, one for each column. A cell with no value is an empty text. */
  readonly rows: readonly (readonly string[])[];
}

/** This function gives an instant as ISO 8601 text in UTC, with no seconds when they are zero. */
function timeText(ms: number): string {
  const at = new Date(ms);
  return Number.isNaN(at.getTime()) ? String(ms) : at.toISOString().replace(":00.000Z", "Z");
}

/** This function gives the text of a cell. An absent value and `null` give an empty text. It does not throw. */
function cellText(value: unknown, kind?: FieldKind): string {
  if (value === undefined || value === null) return "";
  if (kind === "time" && typeof value === "number") return timeText(value);
  if (typeof value !== "object") return String(value);
  if (kind === "point") return `${cellText(fieldOf(value, "lat"))}, ${cellText(fieldOf(value, "lon"))}`;
  return firstNonJson(value, []) === undefined ? JSON.stringify(value) : kindOf(value);
}

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, ...path: readonly string[]): string => cellText(path.reduce<unknown>((at, key) => fieldOf(at, key), value));
/** This function gives the first text that is not empty. */
const firstText = (...texts: readonly string[]): string => texts.find((t) => t !== "") ?? "";

/** This function gives the table of one part, with a column for each field of its rows. With no row, the columns are the fields of the shape. */
function partTable(part: ShapePart, rows: readonly ShapeRow[]): ShapeTable {
  const kinds = new Map(part.fields.map((f) => [f.name, f.kind]));
  const head = rows.length === 0 ? [...kinds.keys()] : [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return { caption: part.name, head, rows: rows.map((row) => head.map((name) => cellText(fieldOf(row, name), kinds.get(name)))) };
}

function boardTables(data: ShapeData): ShapeTable[] {
  const shapes = listOf(data["shapes"]);
  const layers = new Map(listOf(data["layers"]).map((layer) => [text(layer, "id"), text(layer, "name")]));
  const names = new Map(shapes.map((shape) => [text(shape, "id"), firstText(text(shape, "text"), text(shape, "id"))]));
  const endText = (end: unknown): string => {
    const id = text(end, "shape");
    return id === "" ? "a point" : (names.get(id) ?? id);
  };
  const words = (shape: unknown): string => {
    const kind = text(shape, "kind");
    if (kind === "image") return firstText(text(shape, "text"), text(fieldOf(shape, "file"), "name"));
    if (kind !== "arrow") return text(shape, "text");
    const label = text(shape, "text");
    return `from ${endText(fieldOf(shape, "from"))} to ${endText(fieldOf(shape, "to"))}${label === "" ? "" : `: ${label}`}`;
  };
  return [{ caption: "Shapes", head: ["Kind", "Text", "Layer"], rows: shapes.map((shape) => [text(shape, "kind"), words(shape), layers.get(text(shape, "layer")) ?? ""]) }];
}

function roomTables(data: ShapeData): ShapeTable[] {
  const scene = listOf(data["scenes"])[0];
  const room = fieldOf(scene, "room") ?? scene;
  const unit = text(room, "unit");
  const numbers = (value: unknown, separator: string): string => listOf(value).map((n) => cellText(n)).join(separator);
  return [
    {
      caption: "Objects",
      head: ["Name", "Kind", `Size (${unit})`, `Place (${unit})`],
      rows: listOf(fieldOf(scene, "objects")).map((o) => [firstText(text(o, "name"), text(o, "id")), text(o, "kind"), numbers(fieldOf(o, "size"), " × "), numbers(fieldOf(o, "at"), ", ")]),
    },
    {
      caption: "Walls",
      head: ["Wall", `From (${unit})`, `To (${unit})`],
      rows: listOf(fieldOf(room, "walls")).map((w) => [text(w, "id"), numbers(fieldOf(w, "from"), ", "), numbers(fieldOf(w, "to"), ", ")]),
    },
    {
      caption: "Openings",
      head: ["Opening", "Kind", "Wall", `Width (${unit})`, `Height (${unit})`],
      rows: listOf(fieldOf(room, "openings")).map((o) => [text(o, "id"), text(o, "kind"), text(o, "wall"), text(o, "width"), text(o, "height")]),
    },
  ];
}

function mapTables(data: ShapeData): ShapeTable[] {
  const layers = listOf(data["layers"]);
  const nameOf = (layer: unknown): string => firstText(text(layer, "legend"), text(layer, "id"));
  const point = (geometry: unknown): string => {
    const [lon, lat] = text(geometry, "type") === "Point" ? listOf(fieldOf(geometry, "coordinates")) : [];
    return lat === undefined ? "" : `${cellText(lat)}, ${cellText(lon)}`;
  };
  return [
    {
      caption: "Features",
      head: ["Layer", "Name", "Kind", "Latitude, longitude"],
      rows: layers.flatMap((layer) =>
        listOf(fieldOf(layer, "features")).map((f) => {
          const geometry = fieldOf(f, "geometry");
          return [nameOf(layer), firstText(text(f, "properties", "name"), text(f, "properties", "title"), text(f, "id")), text(geometry, "type"), point(geometry)];
        }),
      ),
    },
    { caption: "Sources", head: ["Layer", "Source", "License", "Date"], rows: layers.map((layer) => [nameOf(layer), text(layer, "source", "title"), text(layer, "source", "license"), text(layer, "source", "date")]) },
  ];
}

const pageTables = (data: ShapeData): ShapeTable[] => [
  { caption: "Page", head: ["Title", "Address", "Text"], rows: listOf(data["pages"]).map((page) => [text(page, "title"), text(page, "address"), text(page, "text")]) },
];

/** The tables of the documents. The key is the shape and not its id: another shape with the same id has other parts. */
const TABLES: ReadonlyMap<Shape, (data: ShapeData) => ShapeTable[]> = new Map([
  [BOARD, boardTables],
  [ROOM, roomTables],
  [GEO_MAP, mapTables],
  [PAGE, pageTables],
]);

/**
 * This function gives the data of a shape as tables of texts. Give it the data of a passed `checkShape`.
 *
 * - A board gives its shapes, with the words of each arrow. A room gives its objects, its walls and its openings.
 * - A map gives its features and the source of each layer. A page gives its title and its address or its text.
 * - Each other shape gives one table for each part of the data, with a column for each field. A time is ISO 8601 text.
 *
 * The cells are plain texts from the data. A host that writes HTML escapes them.
 */
export function shapeTables(shape: Shape, data: ShapeData): ShapeTable[] {
  const make = TABLES.get(shape);
  if (make !== undefined) return make(data);
  return shape.parts.flatMap((part) => {
    const rows = fieldOf(data, part.name) as readonly ShapeRow[] | undefined;
    return rows === undefined ? [] : [partTable(part, rows)];
  });
}
