/**
 * The data shapes: named types of rows, with typed fields and their roles. A viewer declares the shapes that it
 * accepts, so a chart plugs into any data of a shape. A shape is also a type of the registry: `shaped` tags data with
 * `TYPE_SYMBOL`, and `dispatch` gives it to the viewer of the type `shape:<id>`. This entry has one dependency,
 * `@mark1russell7/optional`. The root entry keeps no dependency.
 */
import { type Result } from "@mark1russell7/optional";
import { type DecodeError, type Fields } from "@mark1russell7/optional/read";
import { TYPE_SYMBOL, type DataType } from "./types.js";
export type { DecodeError, Path } from "@mark1russell7/optional/read";
/**
 * The kind of the value of a field.
 *
 * - `number`: a finite number.
 * - `text`: a text with a character that is not a space.
 * - `key`: a text or a finite number, for example the id of a node.
 * - `time`: an ISO 8601 date, an ISO 8601 date and time with a zone, or a finite number of milliseconds since
 *   1970-01-01T00:00:00Z. A date with no time is the start of that day in UTC.
 * - `point`: a point of WGS84, `{ lat, lon }`, with a latitude from -90 to 90 and a longitude from -180 to 180.
 */
export type FieldKind = "number" | "text" | "key" | "time" | "point";
/**
 * The role of a field: what a viewer does with it.
 *
 * - `measure`: an amount to plot, for example a value or a weight.
 * - `dimension`: a category that groups the rows, for example a series, a lane or a column.
 * - `time`: an instant on the time axis.
 * - `id`: the identity of a row. Each row of the part has a different id.
 * - `ref`: the id of a row of a part of the same data, for example the parent of a node.
 * - `position`: a place on the Earth.
 * - `label`: a text to show.
 */
export type FieldRole = "measure" | "dimension" | "time" | "id" | "ref" | "position" | "label";
/** A field of the rows of a part. */
export interface ShapeField {
    /** The name of the field in each row. */
    readonly name: string;
    /** The kind of the value. */
    readonly kind: FieldKind;
    /** The role of the field. */
    readonly role: FieldRole;
    /** A row can leave out an optional field, or give `null`. */
    readonly optional?: boolean;
    /** The smallest value of a field of the kind `number`. */
    readonly min?: number;
    /** The name of a field of the same row and kind. The value of this field is not smaller than the value of that field. */
    readonly atLeast?: string;
    /** The part whose `id` field the value names. With `acyclic`, the chain of the values ends at a row with no value. */
    readonly refers?: {
        readonly part: string;
        readonly acyclic?: boolean;
    };
    /** One sentence about the field. */
    readonly description: string;
}
/** A part of the data of a shape: one array of rows. A part with no fields accepts each record. */
export interface ShapePart {
    /** The key of the array in the data. */
    readonly name: string;
    /** The fields of each row. A row can have more fields. The check keeps them. */
    readonly fields: readonly ShapeField[];
    /** The data can leave out an optional part. */
    readonly optional?: boolean;
    /** One sentence about the part. */
    readonly description: string;
}
/** A shape: a named type of the data of a viewer. */
export interface Shape {
    /** The id, for example `time-series`. The registry type of the shape is `shape:<id>`. */
    readonly id: string;
    /** The title for a person. */
    readonly title: string;
    /** One sentence about the shape. */
    readonly description: string;
    /** The parts of the data. */
    readonly parts: readonly ShapePart[];
}
/** A row after the check: each field of the kind `time` is a number of milliseconds. */
export type ShapeRow = Fields;
/** The data of a shape after the check: the rows of each part that the data has. */
export type ShapeData = Readonly<Record<string, readonly ShapeRow[]>>;
/** The shapes of splay, in the order of the list of the site. */
export declare const SHAPES: readonly Shape[];
/** This function gives the shape of an id among `shapes`, or `undefined`. */
export declare function shapeById(id: string, shapes?: readonly Shape[]): Shape | undefined;
/** This function gives the registry type of a shape: `shape:<id>`. */
export declare function shapeType(id: string): DataType;
/**
 * This function gives a copy of `data` with the registry type of the shape `id` in `TYPE_SYMBOL`. `dispatch` then gives
 * the data to the viewer of the type `shape:<id>`. The function does not check the data: call `checkShape` first.
 */
export declare function shaped<T extends object>(id: string, data: T): T & {
    readonly [TYPE_SYMBOL]: string;
};
/**
 * This function checks data against a shape. The data is a record with one array of rows for each part. The result
 * has the rows with their read values: a time is a number of milliseconds, and an absent optional field is gone. The
 * error names the path of the first bad field, for example `["points", 3, "value"]`, and the expected value.
 *
 * The check examines, in this order: the record, each part and each row, each field of a row (its kind, `min` and
 * `atLeast`), the unique ids of each part, and each ref (it names a row, and an `acyclic` chain ends at a root).
 */
export declare function checkShape(shape: Shape, data: unknown): Result<ShapeData, DecodeError>;
/** This function gives the text of a check error for a person, for example `$.points[3].value: expected number, found string`. */
export declare function shapeErrorText(error: DecodeError): string;
/**
 * This function checks a shape that is data, for example a shape of a JSON file. The error names the path of the first
 * bad field of the shape. The rules: an id of lower case words with hyphens, one part or more, part names and field
 * names that are unique, a known kind and role, `min` only on a number, `atLeast` that names an earlier field of the
 * same kind, at most one `id` field in a part, and a `refers` that names a part with an `id` field of the kind `key`.
 */
export declare function checkShapeDefinition(shape: unknown): Result<Shape, DecodeError>;
/** A viewer declaration: the id of a viewer and the shapes that it accepts. */
export interface ViewerDeclaration {
    /** The id of the viewer. */
    readonly id: string;
    /** The title for a person. */
    readonly title: string;
    /** The ids of the shapes that the viewer accepts. The id `*` accepts each shape. */
    readonly accepts: readonly string[];
}
/**
 * This function gives the viewers that accept the shape `id`, in the order of `viewers`. The viewers that name the
 * shape come first, and the viewers that accept each shape (`*`) come after them.
 */
export declare function viewersOf<V extends ViewerDeclaration>(viewers: readonly V[], id: string): V[];
//# sourceMappingURL=shapes.d.ts.map