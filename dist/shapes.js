/**
 * The data shapes: named types of rows, with typed fields and their roles. A viewer declares the shapes that it
 * accepts, so a chart plugs into any data of a shape. A shape is also a type of the registry: `shaped` tags data with
 * `TYPE_SYMBOL`, and `dispatch` gives it to the viewer of the type `shape:<id>`. This entry has one dependency,
 * `@mark1russell7/optional`. The root entry keeps no dependency.
 */
import { err, ok } from "@mark1russell7/optional";
import { fieldOf, isRecord, kindOf, pathText, readNumber, readText, readTime } from "@mark1russell7/optional/read";
import { TYPE_SYMBOL } from "./types.js";
const field = (name, kind, role, description, more = {}) => ({ name, kind, role, description, ...more });
/** The shapes of splay, in the order of the list of the site. */
export const SHAPES = [
    {
        id: "time-series",
        title: "Time series",
        description: "Values over time, in one or more series.",
        parts: [
            {
                name: "points",
                description: "One value at one time.",
                fields: [
                    field("time", "time", "time", "The time of the value."),
                    field("value", "number", "measure", "The value."),
                    field("series", "text", "dimension", "The series of the value. The rows with no series are one series.", { optional: true }),
                ],
            },
        ],
    },
    {
        id: "categories",
        title: "Categories",
        description: "One value for each name.",
        parts: [
            {
                name: "items",
                description: "A name and its value.",
                fields: [field("name", "text", "dimension", "The name of the category."), field("value", "number", "measure", "The value of the category.")],
            },
        ],
    },
    {
        id: "distribution",
        title: "Distribution",
        description: "Many values of one quantity.",
        parts: [{ name: "values", description: "One value.", fields: [field("value", "number", "measure", "The value.")] }],
    },
    {
        id: "graph",
        title: "Graph",
        description: "Nodes and the edges between them.",
        parts: [
            {
                name: "nodes",
                description: "A node.",
                fields: [field("id", "key", "id", "The id of the node."), field("label", "text", "label", "The text of the node.", { optional: true })],
            },
            {
                name: "edges",
                description: "An edge from one node to another node.",
                fields: [
                    field("source", "key", "ref", "The id of the start node.", { refers: { part: "nodes" } }),
                    field("target", "key", "ref", "The id of the end node.", { refers: { part: "nodes" } }),
                    field("weight", "number", "measure", "The weight of the edge.", { optional: true }),
                ],
            },
        ],
    },
    {
        id: "tree",
        title: "Tree",
        description: "Nodes, each with one parent or none.",
        parts: [
            {
                name: "nodes",
                description: "A node. A node with no parent is a root.",
                fields: [
                    field("id", "key", "id", "The id of the node."),
                    field("parent", "key", "ref", "The id of the parent node.", { optional: true, refers: { part: "nodes", acyclic: true } }),
                    field("label", "text", "label", "The text of the node.", { optional: true }),
                    field("value", "number", "measure", "The value of the node.", { optional: true }),
                ],
            },
        ],
    },
    {
        id: "table",
        title: "Table",
        description: "Rows of records with any fields.",
        parts: [{ name: "rows", description: "A record.", fields: [] }],
    },
    {
        id: "lanes",
        title: "Lanes",
        description: "Spans of time, each in one lane.",
        parts: [
            {
                name: "spans",
                description: "One span of time.",
                fields: [
                    field("lane", "text", "dimension", "The lane of the span."),
                    field("start", "time", "time", "The start of the span."),
                    field("end", "time", "time", "The end of the span.", { atLeast: "start" }),
                    field("label", "text", "label", "The text of the span.", { optional: true }),
                ],
            },
        ],
    },
    {
        id: "flow",
        title: "Flow",
        description: "Amounts that go from a source to a target.",
        parts: [
            {
                name: "links",
                description: "One amount from a source to a target.",
                fields: [
                    field("source", "text", "dimension", "The name of the source."),
                    field("target", "text", "dimension", "The name of the target."),
                    field("amount", "number", "measure", "The amount.", { min: 0 }),
                ],
            },
        ],
    },
    {
        id: "matrix",
        title: "Matrix",
        description: "One value for each pair of a row and a column.",
        parts: [
            {
                name: "cells",
                description: "One cell.",
                fields: [
                    field("row", "text", "dimension", "The row of the cell."),
                    field("column", "text", "dimension", "The column of the cell."),
                    field("value", "number", "measure", "The value of the cell."),
                ],
            },
        ],
    },
    {
        id: "places",
        title: "Places",
        description: "Values at points on the Earth.",
        parts: [
            {
                name: "places",
                description: "One value at one point.",
                fields: [
                    field("point", "point", "position", "The point, as WGS84 latitude and longitude in degrees."),
                    field("value", "number", "measure", "The value at the point.", { optional: true }),
                    field("label", "text", "label", "The name of the place.", { optional: true }),
                ],
            },
        ],
    },
];
/** This function gives the shape of an id among `shapes`, or `undefined`. */
export function shapeById(id, shapes = SHAPES) {
    return shapes.find((shape) => shape.id === id);
}
/** This function gives the registry type of a shape: `shape:<id>`. */
export function shapeType(id) {
    return `shape:${id}`;
}
/**
 * This function gives a copy of `data` with the registry type of the shape `id` in `TYPE_SYMBOL`. `dispatch` then gives
 * the data to the viewer of the type `shape:<id>`. The function does not check the data: call `checkShape` first.
 */
export function shaped(id, data) {
    return { ...data, [TYPE_SYMBOL]: shapeType(id) };
}
const fail = (path, expected, value) => err({ path, expected, found: kindOf(value) });
const KIND_TEXT = {
    number: "number",
    text: "text",
    key: "text or number",
    time: "ISO 8601 time or number of milliseconds",
    point: "point { lat, lon }",
};
/** This function reads one value of a kind. It gives `undefined` for a value of a different kind. */
function readKind(kind, value) {
    switch (kind) {
        case "number":
            return readNumber(value);
        case "text":
            return readText(value);
        case "key":
            return readNumber(value) ?? readText(value);
        case "time":
            return readNumber(value) ?? readTime(value);
        case "point": {
            const lat = readNumber(fieldOf(value, "lat"));
            const lon = readNumber(fieldOf(value, "lon"));
            if (lat === undefined || lon === undefined || lat < -90 || lat > 90 || lon < -180 || lon > 180)
                return undefined;
            return { lat, lon };
        }
    }
}
/** This function checks the rows of one part, field by field, and gives the rows with their read values. */
function checkRows(part, rows, at) {
    if (!Array.isArray(rows))
        return fail(at, "array of rows", rows);
    const out = [];
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!isRecord(row))
            return fail([...at, i], "record", row);
        const read = { ...row };
        for (const f of part.fields) {
            const value = fieldOf(row, f.name);
            const path = [...at, i, f.name];
            if (value === undefined || value === null) {
                if (f.optional) {
                    delete read[f.name];
                    continue;
                }
                return fail(path, KIND_TEXT[f.kind], value);
            }
            const got = readKind(f.kind, value);
            if (got === undefined)
                return fail(path, KIND_TEXT[f.kind], value);
            if (f.min !== undefined && got < f.min)
                return fail(path, `number of at least ${f.min}`, value);
            read[f.name] = got;
        }
        for (const f of part.fields) {
            if (f.atLeast === undefined || read[f.name] === undefined || read[f.atLeast] === undefined)
                continue;
            if (read[f.name] < read[f.atLeast])
                return fail([...at, i, f.name], `value not smaller than ${f.atLeast}`, row[f.name]);
        }
        out.push(read);
    }
    return ok(out);
}
/** The key of an id in a set: a number and a text of the same digits are two different ids. */
const idKey = (value) => `${typeof value}:${String(value)}`;
/** This function checks the ids of each part and the refs to them, after the check of the rows. */
function checkLinks(shape, data) {
    const ids = new Map();
    for (const part of shape.parts) {
        const idField = part.fields.find((f) => f.role === "id");
        const rows = data[part.name];
        if (idField === undefined || rows === undefined)
            continue;
        const seen = new Map();
        for (let i = 0; i < rows.length; i++) {
            const key = idKey(rows[i][idField.name]);
            if (seen.has(key))
                return fail([part.name, i, idField.name], "unique id", rows[i][idField.name]);
            seen.set(key, i);
        }
        ids.set(part.name, seen);
    }
    for (const part of shape.parts) {
        const rows = data[part.name];
        if (rows === undefined)
            continue;
        for (const f of part.fields) {
            if (f.refers === undefined)
                continue;
            const target = ids.get(f.refers.part);
            for (let i = 0; i < rows.length; i++) {
                const value = rows[i][f.name];
                if (value === undefined)
                    continue;
                if (target === undefined || !target.has(idKey(value)))
                    return fail([part.name, i, f.name], `id of a row of ${f.refers.part}`, value);
            }
            if (f.refers.acyclic && f.refers.part === part.name) {
                const cycle = firstCycle(rows, f.name, target);
                if (cycle !== undefined)
                    return fail([part.name, cycle, f.name], "chain that ends at a row with no " + f.name, rows[cycle][f.name]);
            }
        }
    }
    return ok(data);
}
/** This function gives the index of the first row whose chain of `name` comes back to a row of the chain, or `undefined`. */
function firstCycle(rows, name, index) {
    // 0: not seen, 1: on the chain of this walk, 2: its chain ends at a root.
    const state = new Uint8Array(rows.length);
    for (let start = 0; start < rows.length; start++) {
        const chain = [];
        let at = start;
        while (at !== undefined && state[at] === 0) {
            state[at] = 1;
            chain.push(at);
            const next = rows[at][name];
            at = next === undefined ? undefined : index.get(idKey(next));
        }
        if (at !== undefined && state[at] === 1)
            return Math.min(...chain.slice(chain.indexOf(at)));
        for (const i of chain)
            state[i] = 2;
    }
    return undefined;
}
/**
 * This function checks data against a shape. The data is a record with one array of rows for each part. The result
 * has the rows with their read values: a time is a number of milliseconds, and an absent optional field is gone. The
 * error names the path of the first bad field, for example `["points", 3, "value"]`, and the expected value.
 *
 * The check examines, in this order: the record, each part and each row, each field of a row (its kind, `min` and
 * `atLeast`), the unique ids of each part, and each ref (it names a row, and an `acyclic` chain ends at a root).
 */
export function checkShape(shape, data) {
    if (!isRecord(data))
        return fail([], "record", data);
    const out = {};
    for (const part of shape.parts) {
        const rows = fieldOf(data, part.name);
        if (rows === undefined && part.optional)
            continue;
        const result = checkRows(part, rows, [part.name]);
        if (result.tag === "err")
            return result;
        out[part.name] = result.value;
    }
    return checkLinks(shape, out);
}
/** This function gives the text of a check error for a person, for example `$.points[3].value: expected number, found string`. */
export function shapeErrorText(error) {
    return `${pathText(error.path)}: expected ${error.expected}, found ${error.found}`;
}
const NAME = /^[a-z][a-z0-9-]*$/;
const FIELD_NAME = /^[A-Za-z_][\w]*$/;
const KINDS = ["number", "text", "key", "time", "point"];
const ROLES = ["measure", "dimension", "time", "id", "ref", "position", "label"];
/**
 * This function checks a shape that is data, for example a shape of a JSON file. The error names the path of the first
 * bad field of the shape. The rules: an id of lower case words with hyphens, one part or more, part names and field
 * names that are unique, a known kind and role, `min` only on a number, `atLeast` that names an earlier field of the
 * same kind, at most one `id` field in a part, and a `refers` that names a part with an `id` field of the kind `key`.
 */
export function checkShapeDefinition(shape) {
    if (!isRecord(shape))
        return fail([], "record", shape);
    const id = fieldOf(shape, "id");
    if (typeof id !== "string" || !NAME.test(id))
        return fail(["id"], "id of lower case words with hyphens", id);
    for (const key of ["title", "description"]) {
        if (readText(fieldOf(shape, key)) === undefined)
            return fail([key], "text", fieldOf(shape, key));
    }
    const parts = fieldOf(shape, "parts");
    if (!Array.isArray(parts) || parts.length === 0)
        return fail(["parts"], "array of one part or more", parts);
    const partNames = new Map();
    for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        if (!isRecord(part))
            return fail(["parts", p], "record", part);
        const name = fieldOf(part, "name");
        if (typeof name !== "string" || !FIELD_NAME.test(name) || partNames.has(name))
            return fail(["parts", p, "name"], "unique part name", name);
        partNames.set(name, part);
        if (readText(fieldOf(part, "description")) === undefined)
            return fail(["parts", p, "description"], "text", fieldOf(part, "description"));
        const optional = fieldOf(part, "optional");
        if (optional !== undefined && typeof optional !== "boolean")
            return fail(["parts", p, "optional"], "boolean", optional);
        const fields = fieldOf(part, "fields");
        if (!Array.isArray(fields))
            return fail(["parts", p, "fields"], "array of fields", fields);
        const seen = new Map();
        let idFields = 0;
        for (let i = 0; i < fields.length; i++) {
            const f = fields[i];
            const at = ["parts", p, "fields", i];
            if (!isRecord(f))
                return fail(at, "record", f);
            const fname = fieldOf(f, "name");
            if (typeof fname !== "string" || !FIELD_NAME.test(fname) || seen.has(fname))
                return fail([...at, "name"], "unique field name", fname);
            const kind = fieldOf(f, "kind");
            if (!KINDS.includes(kind))
                return fail([...at, "kind"], `one of ${KINDS.join(", ")}`, kind);
            const role = fieldOf(f, "role");
            if (!ROLES.includes(role))
                return fail([...at, "role"], `one of ${ROLES.join(", ")}`, role);
            if (readText(fieldOf(f, "description")) === undefined)
                return fail([...at, "description"], "text", fieldOf(f, "description"));
            const fopt = fieldOf(f, "optional");
            if (fopt !== undefined && typeof fopt !== "boolean")
                return fail([...at, "optional"], "boolean", fopt);
            const min = fieldOf(f, "min");
            if (min !== undefined && (kind !== "number" || readNumber(min) === undefined))
                return fail([...at, "min"], "number on a field of the kind number", min);
            const atLeast = fieldOf(f, "atLeast");
            if (atLeast !== undefined && (typeof atLeast !== "string" || seen.get(atLeast) !== kind || (kind !== "number" && kind !== "time"))) {
                return fail([...at, "atLeast"], "name of an earlier number or time field of the same kind", atLeast);
            }
            if (role === "id") {
                idFields++;
                if (kind !== "key" || idFields > 1 || fopt === true)
                    return fail([...at, "role"], "one required id field of the kind key in a part", role);
            }
            seen.set(fname, kind);
        }
    }
    for (let p = 0; p < parts.length; p++) {
        const fields = fieldOf(parts[p], "fields");
        for (let i = 0; i < fields.length; i++) {
            const refers = fieldOf(fields[i], "refers");
            if (refers === undefined)
                continue;
            const at = ["parts", p, "fields", i, "refers"];
            const target = partNames.get(fieldOf(refers, "part"));
            const targetFields = fieldOf(target, "fields");
            const hasId = Array.isArray(targetFields) && targetFields.some((f) => fieldOf(f, "role") === "id");
            if (!isRecord(refers) || !hasId)
                return fail([...at, "part"], "name of a part with an id field", fieldOf(refers, "part"));
            if (fieldOf(fields[i], "kind") !== "key")
                return fail(["parts", p, "fields", i, "kind"], "key on a field with refers", fieldOf(fields[i], "kind"));
            const acyclic = fieldOf(refers, "acyclic");
            if (acyclic !== undefined && typeof acyclic !== "boolean")
                return fail([...at, "acyclic"], "boolean", acyclic);
        }
    }
    return ok(shape);
}
/**
 * This function gives the viewers that accept the shape `id`, in the order of `viewers`. The viewers that name the
 * shape come first, and the viewers that accept each shape (`*`) come after them.
 */
export function viewersOf(viewers, id) {
    const named = viewers.filter((viewer) => viewer.accepts.includes(id));
    const any = viewers.filter((viewer) => !viewer.accepts.includes(id) && viewer.accepts.includes("*"));
    return [...named, ...any];
}
//# sourceMappingURL=shapes.js.map