/**
 * The shapes of documents: a board, a room, a map and a page. The rows of these shapes hold nested values, so each shape
 * has a JSON Schema for them. This module is a part of the entry `/shapes`. It imports no package that draws a document.
 * Each schema tells the form of the data, and a package keeps its own limits and its own reader.
 */

import type { JsonSchema } from "@mark1russell7/optional/schema";
import type { FieldKind, FieldRole, Shape, ShapeField } from "./shapes.js";

const DIALECT = "https://json-schema.org/draft/2020-12/schema";

const required = (name: string, kind: FieldKind, role: FieldRole, description: string, more: Partial<ShapeField> = {}): ShapeField => ({ name, kind, role, description, ...more });
const optional = (name: string, kind: FieldKind, role: FieldRole, description: string): ShapeField => ({ name, kind, role, description, optional: true });

const TEXT: JsonSchema = { type: "string", minLength: 1 };
const NUMBER: JsonSchema = { type: "number" };
const POSITIVE: JsonSchema = { type: "number", exclusiveMinimum: 0 };
const ref = (name: string): JsonSchema => ({ $ref: `#/$defs/${name}` });
const listOf = (items: JsonSchema, more: Readonly<Record<string, unknown>> = {}): JsonSchema => ({ type: "array", items, ...more });
const is = (key: string, ...values: readonly string[]): JsonSchema => ({ required: [key], properties: { [key]: { enum: values } } });

const BOARD_ID: JsonSchema = { type: "string", pattern: "^[A-Za-z0-9_-]{1,40}$" };

/** A drawing board: the arrays `layers` and `shapes` of a board document. */
export const BOARD: Shape = {
  id: "board",
  title: "Board",
  description: "A drawing board: its layers, and its shapes from the back to the front.",
  parts: [
    {
      name: "layers",
      description: "One layer of the board.",
      minRows: 1,
      fields: [
        required("id", "key", "id", "The id of the layer."),
        required("name", "text", "label", "The name of the layer."),
        optional("hidden", "json", "content", "With true, a viewer does not show the shapes of the layer."),
        optional("locked", "json", "content", "With true, a person cannot change the shapes of the layer."),
      ],
    },
    {
      name: "shapes",
      description: "One shape of the board. The order of the rows is the paint order.",
      fields: [
        required("id", "key", "id", "The id of the shape."),
        required("layer", "key", "ref", "The id of the layer of the shape.", { refers: { part: "layers" } }),
        required("kind", "text", "dimension", "The kind of the shape: box, note, text, arrow or image."),
        optional("rect", "json", "content", "The rectangle of a box, a note or an image: { x, y, w, h }. The y axis points down."),
        optional("at", "json", "content", "The top left corner of a text: { x, y }."),
        optional("from", "json", "content", "The start of an arrow: { shape } with the id of a shape, or { at } with a point."),
        optional("to", "json", "content", "The end of an arrow: { shape } with the id of a shape, or { at } with a point."),
        optional("text", "json", "content", "The text of the shape. It can be empty."),
        optional("outline", "text", "dimension", "The outline of a box: rect, rounded, ellipse or diamond."),
        optional("color", "text", "dimension", "The color of a note: yellow, pink, blue, green, orange or purple."),
        optional("size", "text", "dimension", "The size of a text: small, medium, large or title."),
        optional("head", "text", "dimension", "The head of an arrow: arrow, none or dot."),
        optional("file", "json", "content", "The stored file of an image: { $file, type?, name? }, where $file is the SHA-256 of its bytes."),
        optional("block", "text", "dimension", "The id of the block of a box in a catalog of blocks."),
        optional("link", "text", "dimension", "The id of the link of an arrow in a catalog of blocks."),
      ],
    },
  ],
  schema: {
    $schema: DIALECT,
    type: "object",
    required: ["layers", "shapes"],
    properties: {
      layers: listOf(
        {
          type: "object",
          required: ["id", "name"],
          properties: { id: BOARD_ID, name: TEXT, hidden: { type: "boolean" }, locked: { type: "boolean" } },
        },
        { minItems: 1 },
      ),
      shapes: listOf({
        type: "object",
        required: ["id", "layer", "kind"],
        properties: {
          id: BOARD_ID,
          layer: BOARD_ID,
          kind: { enum: ["box", "note", "text", "arrow", "image"] },
          rect: ref("rect"),
          at: ref("point"),
          from: ref("end"),
          to: ref("end"),
          text: { type: "string" },
          outline: { enum: ["rect", "rounded", "ellipse", "diamond"] },
          color: { enum: ["yellow", "pink", "blue", "green", "orange", "purple"] },
          size: { enum: ["small", "medium", "large", "title"] },
          head: { enum: ["arrow", "none", "dot"] },
          file: ref("file"),
          block: TEXT,
          link: TEXT,
        },
        allOf: [
          { if: is("kind", "box", "note"), then: { required: ["rect"] } },
          { if: is("kind", "image"), then: { required: ["rect", "file"] } },
          { if: is("kind", "text"), then: { required: ["at", "text"] } },
          { if: is("kind", "arrow"), then: { required: ["from", "to"] } },
        ],
      }),
    },
    $defs: {
      point: { type: "object", required: ["x", "y"], properties: { x: NUMBER, y: NUMBER } },
      rect: { type: "object", required: ["x", "y", "w", "h"], properties: { x: NUMBER, y: NUMBER, w: POSITIVE, h: POSITIVE } },
      file: {
        description: "A stored file: the reference value of a media document.",
        type: "object",
        required: ["$file"],
        properties: { $file: { type: "string", pattern: "^[0-9a-f]{64}$" }, type: TEXT, name: TEXT },
      },
      end: {
        description: "One end of an arrow: a shape or a free point, and not the two.",
        type: "object",
        properties: { shape: BOARD_ID, at: ref("point") },
        if: { required: ["shape"] },
        then: { properties: { at: false } },
        else: { required: ["at"] },
      },
    },
  },
};

/** A room: one record of the format `scene/2` or `room/2`, or of version 1 of one of them. */
export const ROOM: Shape = {
  id: "room",
  title: "Room",
  description: "One room with its walls, openings, placed objects and layers.",
  parts: [
    {
      name: "scenes",
      description: "The scene, or the room of a scene with no objects.",
      minRows: 1,
      maxRows: 1,
      fields: [
        required("schema", "text", "label", "The name of the format of the record: scene/2, room/2, scene/1 or room/1."),
        optional("name", "text", "label", "The name of the scene or of the room."),
        optional("room", "json", "content", "The room of a scene, as a record of the format room/2."),
        optional("objects", "json", "content", "The placed objects of a scene."),
        optional("layers", "json", "content", "The records of the add-ons of a scene, by the name of the layer, for example electrical/1."),
        optional("unit", "text", "label", "The unit of the lengths of a room: m, cm, mm, ft or in."),
        optional("height", "number", "measure", "The height of the walls of a room."),
        optional("wallThickness", "number", "measure", "The thickness of the walls of a room."),
        optional("walls", "json", "content", "The walls of a room."),
        optional("openings", "json", "content", "The doors, windows and gaps of a room."),
        optional("floors", "json", "content", "The floors of a room."),
      ],
    },
  ],
  schema: {
    $schema: DIALECT,
    type: "object",
    required: ["scenes"],
    properties: {
      scenes: listOf(
        {
          type: "object",
          required: ["schema"],
          properties: { schema: { type: "string", pattern: "^(scene|room)/[12]$" } },
          allOf: [
            {
              if: { required: ["schema"], properties: { schema: { pattern: "^scene/" } } },
              then: {
                required: ["room"],
                properties: {
                  name: { type: "string" },
                  room: ref("room"),
                  objects: listOf(ref("object")),
                  layers: { type: "object", propertyNames: { pattern: "^[a-z][a-z0-9-]*/[0-9]+$" } },
                },
              },
            },
            { if: { required: ["schema"], properties: { schema: { pattern: "^room/" } } }, then: ref("room") },
          ],
        },
        { minItems: 1, maxItems: 1 },
      ),
    },
    $defs: {
      point: { description: "A point of the plan: [x, y].", ...(listOf(NUMBER, { minItems: 2, maxItems: 2 }) as object) },
      room: {
        type: "object",
        required: ["schema", "unit", "height", "wallThickness", "walls"],
        properties: {
          schema: { type: "string", pattern: "^room/[12]$" },
          name: { type: "string" },
          unit: { enum: ["m", "cm", "mm", "ft", "in"] },
          height: NUMBER,
          wallThickness: NUMBER,
          walls: listOf(ref("wall")),
          openings: listOf(ref("opening")),
          floors: listOf(ref("floor")),
        },
      },
      wall: {
        type: "object",
        required: ["id", "from", "to"],
        properties: { id: TEXT, from: ref("point"), to: ref("point"), thickness: NUMBER, height: NUMBER, side: { enum: ["center", "left", "right"] } },
      },
      opening: {
        type: "object",
        required: ["id", "wall", "kind", "offset", "width", "height"],
        properties: { id: TEXT, wall: TEXT, kind: { enum: ["door", "window", "gap"] }, offset: NUMBER, width: NUMBER, sill: NUMBER, height: NUMBER },
      },
      floor: { type: "object", required: ["id", "ring"], properties: { id: TEXT, name: { type: "string" }, ring: listOf(ref("point")) } },
      object: {
        type: "object",
        required: ["id", "kind", "size", "at"],
        properties: {
          id: TEXT,
          kind: TEXT,
          name: { type: "string" },
          size: { description: "The size along x, along y, and the height.", ...(listOf(NUMBER, { minItems: 3, maxItems: 3 }) as object) },
          at: ref("point"),
          lift: NUMBER,
          turn: NUMBER,
          parent: TEXT,
        },
      },
    },
  },
};

const GRAY: JsonSchema = { type: "number", minimum: 0, maximum: 1, description: "The gray level, from 0 (black) to 1 (white)." };
/** This function gives the rule of the coordinates of one kind of geometry. */
const coordinates = (type: string, form: JsonSchema): JsonSchema => ({ if: is("type", type), then: { required: ["coordinates"], properties: { coordinates: form } } });

/** A map of the Earth: layers of GeoJSON features, each with a style and a source. */
export const GEO_MAP: Shape = {
  id: "geo-map",
  title: "Map",
  description: "Layers of GeoJSON features on the Earth, each with a style and a source.",
  parts: [
    {
      name: "layers",
      description: "One layer. The order of the rows is from the bottom to the top.",
      fields: [
        required("id", "key", "id", "The id of the layer: lower case letters, digits and hyphens."),
        required("features", "json", "content", "The GeoJSON features. Each position is [lon, lat] on WGS84."),
        required("style", "json", "content", "The style of the layer: a stroke, a fill, a point symbol, or more than one."),
        required("source", "json", "content", "The source of the features: { title, license, url?, date? }."),
        optional("legend", "text", "label", "The text of the layer in the legend."),
        optional("filter", "json", "content", "The filter of the features, as data of the viewer."),
        optional("label", "json", "content", "The rule of the labels of the features, as data of the viewer."),
        optional("simplifyMm", "number", "measure", "The largest error of a simplified line on the paper, in millimetres."),
      ],
    },
  ],
  schema: {
    $schema: DIALECT,
    type: "object",
    required: ["layers"],
    properties: {
      layers: listOf({
        type: "object",
        required: ["id", "features", "style", "source"],
        properties: {
          id: { type: "string", pattern: "^[a-z][a-z0-9-]*$" },
          features: listOf(ref("feature")),
          style: ref("style"),
          source: {
            type: "object",
            required: ["title", "license"],
            properties: { title: TEXT, license: TEXT, url: { type: "string" }, date: { type: "string" } },
          },
          legend: TEXT,
          filter: { type: "object" },
          label: { type: "object" },
          simplifyMm: POSITIVE,
        },
      }),
    },
    $defs: {
      style: {
        description: "The style of a layer. It has a stroke, a fill or a point, so it draws something.",
        type: "object",
        anyOf: [{ required: ["stroke"] }, { required: ["fill"] }, { required: ["point"] }],
        properties: {
          stroke: { type: "object", required: ["widthMm"], properties: { widthMm: POSITIVE, gray: GRAY, dashMm: listOf(POSITIVE) } },
          fill: { type: "object", anyOf: [{ required: ["gray"] }, { required: ["hatch"] }], properties: { gray: GRAY, hatch: ref("hatch") } },
          point: {
            type: "object",
            required: ["symbol", "sizeMm"],
            properties: { symbol: { enum: ["circle", "square", "triangle", "diamond", "cross"] }, sizeMm: POSITIVE, filled: { type: "boolean" } },
          },
        },
      },
      hatch: {
        type: "object",
        required: ["angleDegrees", "spacingMm", "widthMm"],
        properties: { angleDegrees: NUMBER, spacingMm: POSITIVE, widthMm: POSITIVE, cross: { type: "boolean" } },
      },
      feature: {
        type: "object",
        required: ["type", "geometry"],
        properties: {
          type: { const: "Feature" },
          id: { type: ["string", "number"] },
          properties: { type: ["object", "null"] },
          geometry: { if: { type: "null" }, else: ref("geometry") },
        },
      },
      geometry: {
        type: "object",
        required: ["type"],
        properties: { type: { enum: ["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"] } },
        allOf: [
          coordinates("Point", ref("position")),
          coordinates("MultiPoint", listOf(ref("position"))),
          coordinates("LineString", ref("line")),
          coordinates("MultiLineString", listOf(ref("line"))),
          coordinates("Polygon", listOf(ref("ring"))),
          coordinates("MultiPolygon", listOf(listOf(ref("ring")))),
          { if: is("type", "GeometryCollection"), then: { required: ["geometries"], properties: { geometries: listOf(ref("geometry")) } } },
        ],
      },
      position: {
        description: "A position of GeoJSON: [lon, lat], or [lon, lat, height].",
        type: "array",
        minItems: 2,
        prefixItems: [
          { type: "number", minimum: -180, maximum: 180 },
          { type: "number", minimum: -90, maximum: 90 },
        ],
        items: NUMBER,
      },
      line: listOf(ref("position"), { minItems: 2 }),
      ring: { description: "A closed line: its last position is equal to its first position. The schema does not compare the two.", ...(listOf(ref("position"), { minItems: 4 }) as object) },
    },
  },
};

/** A page in a frame: a title, and an address or a text. */
export const PAGE: Shape = {
  id: "page",
  title: "Page",
  description: "One document in a frame: its title, and its address or its text.",
  parts: [
    {
      name: "pages",
      description: "The document. It has an address or a text, and not the two.",
      minRows: 1,
      maxRows: 1,
      fields: [
        required("title", "text", "label", "The title of the document. It is also the name of the frame."),
        optional("address", "text", "label", "The address of the document: https, http, or a path on the same site that starts with one slash."),
        optional("text", "text", "label", "The text of the document. A viewer shows it as text and not as HTML."),
      ],
    },
  ],
  schema: {
    $schema: DIALECT,
    type: "object",
    required: ["pages"],
    properties: {
      pages: listOf(
        {
          type: "object",
          required: ["title"],
          properties: {
            title: TEXT,
            // A browser reads a backslash as a slash, and it drops a tab and a line break. Thus `/\host` and `/<tab>/host`
            // are addresses of a different site. The pattern refuses them, and each scheme that runs code.
            address: { type: "string", pattern: "^(https?://[^\\s\\\\]+|/(?!/)[^\\s\\\\]*)$" },
            text: TEXT,
          },
          if: { required: ["address"] },
          then: { properties: { text: false } },
          else: { required: ["text"] },
        },
        { minItems: 1, maxItems: 1 },
      ),
    },
  },
};

/** The shapes of documents, in the order of the list of the site. */
export const DOCUMENT_SHAPES: readonly Shape[] = [BOARD, ROOM, GEO_MAP, PAGE];
