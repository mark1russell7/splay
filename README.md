# Splay

[![npm version](https://img.shields.io/npm/v/@mark1russell7/splay.svg)](https://www.npmjs.com/package/@mark1russell7/splay)
[![CI](https://github.com/mark1russell7/splay/actions/workflows/ci.yml/badge.svg)](https://github.com/mark1russell7/splay/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/@mark1russell7/splay.svg)](./LICENSE)
[![Part of client](https://img.shields.io/badge/part%20of-client-1f3fbf)](https://mark1russell7.github.io/client/)

**Live site: [mark1russell7.github.io/splay](https://mark1russell7.github.io/splay/).** Edit JSON, and see `dispatch` render it with three viewer sets.

**Minimal recursive data renderer** - A framework-agnostic core for type-driven rendering.

**181 lines** of TypeScript that provide the complete recursive dispatch algorithm for rendering any data structure based on its type.

```bash
npm install @mark1russell7/splay
```

```typescript
import { createRegistry, dispatch } from "@mark1russell7/splay";

const registry = createRegistry<string>();
registry.register("string", (ctx) => `"${ctx.data}"`);
registry.register("number", (ctx) => String(ctx.data));
registry.register("array", (ctx) =>
  `[${(ctx.data as unknown[]).map((item, i) => ctx.render(item, ctx.size, `${ctx.path}[${i}]`)).join(", ")}]`
);

console.log(dispatch(["hello", 42, ["nested"]], { width: 100, height: 100 }, "$", { registry }));
// ["hello", 42, ["nested"]]
```

Splay is part of the [client monorepo](https://github.com/mark1russell7/client): [`@mark1russell7/client-splay`](https://github.com/mark1russell7/client/tree/main/packages/client-splay) renders procedure results with it (see [the client site](https://mark1russell7.github.io/client/)).

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Installation](#installation)
- [Core Concepts](#core-concepts)
- [API Reference](#api-reference)
- [Framework Adapters](#framework-adapters)
- [Design Philosophy](#design-philosophy)
- [Dependencies](#dependencies)
- [License](#license)

## Overview

Splay is a framework-agnostic rendering engine that uses **type-driven dispatch** to recursively render any data structure. Instead of hardcoding UI components for specific data shapes, you register viewer factories for types (e.g., "string", "user", "product") and Splay automatically selects and executes the correct viewer based on runtime type inference.

### Key Features

- **Framework Agnostic**: Core has zero framework dependencies - works with React, Vue, Solid, Svelte, or plain strings
- **Type-Driven**: Automatically infers types or use `TYPE_SYMBOL` for custom types
- **Recursive**: Viewers can render nested data via `ctx.render()`
- **Minimal**: Only ~180 lines of TypeScript
- **Layout Utilities**: Built-in grid, list, and split layout calculators
- **Async Resolution**: Handle dynamic/async values with `resolve()`
- **Data Shapes**: The entry `/shapes` names the kinds of data that a viewer draws, and checks data against them. It finds the viewers of a shape, and gives the data as text tables
- **Bindings**: The entry `/bind` maps a source of rows to a shape with data, checks the rows, and follows a live source
- **Query steps**: The entry `/bind-query` filters, sorts and groups the rows of a binding with a query as data
- **Live sources**: The entry `/bind-live` binds a part to the rows of a table with a small config, and the part follows each change
- **Live parts**: The entry `/live` gives a component each new answer of an operation, with a small config as data and one function of the host
- **Chart documents**: The entry `/chart` holds a chart as data: a title, a binding, formula columns, a viewer and limit lines
- **Chart viewers**: The entry `/chart-viewers` has the component records of five chart viewers
- **Safe links**: The entry `/links` refuses a link address that runs a script
- **DOM helpers**: The entry `/dom` has the element builders `h`, `s` and `el`, and the watch of the theme, in one file with no import
- **The kit**: The entry `/kit` has a toggle, a choice and a drag, each control with a component record and a mount
- **Sounds**: The entry `/sounds` plays a short sound for each event of a page, from sets of sounds as data, with no sound file
- **Frames**: The entry `/frame` shows HTML that a page does not trust in a sandboxed frame, with its rules as data, and a finished page of the host as a component

## Architecture

```mermaid
graph TD
    A[Application] -->|dispatch data, size, path, config| B[dispatch]
    B --> C[inferType]
    C -->|type string| D[registry.get]
    D -->|ViewerFactory| E[factory]
    E -->|RenderContext| F[Output]
    E -->|ctx.render nested| B

    subgraph "Core Modules"
        C
        D
        G[resolve]
        H[layout]
        I[path]
    end

    style B fill:#e1f5ff
    style E fill:#fff4e1
    style F fill:#e8f5e9
```

### Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              APPLICATION                                     │
│                                                                              │
│   const output = dispatch(data, size, "$", { registry });                   │
│                                                                              │
└───────────────────────────────────────┬─────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                               dispatch()                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                                                                        │  │
│  │   1. inferType(data)         ───►  "user" | "array" | "string" | ...  │  │
│  │                                            │                           │  │
│  │                                            ▼                           │  │
│  │   2. registry.get(type)      ───►  ViewerFactory | undefined          │  │
│  │                                            │                           │  │
│  │                                            ▼                           │  │
│  │   3. factory(context)        ───►  Output (ReactNode, string, etc)    │  │
│  │         │                                                              │  │
│  │         │ ctx.render(nested, size, path)                              │  │
│  │         └────────────────────────────► dispatch() (recursive)         │  │
│  │                                                                        │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                              CORE MODULES                                    │
│                                                                              │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐  ┌─────────────┐  │
│  │    infer.ts   │  │  registry.ts  │  │  dispatch.ts  │  │  resolve.ts │  │
│  │               │  │               │  │               │  │             │  │
│  │ inferType()   │  │ createRegistry│  │  dispatch()   │  │ resolve()   │  │
│  │ TYPE_SYMBOL   │  │ register()    │  │               │  │ isDynamic() │  │
│  │               │  │ get(), has()  │  │               │  │             │  │
│  └───────────────┘  └───────────────┘  └───────────────┘  └─────────────┘  │
│                                                                              │
│  ┌───────────────┐  ┌───────────────┐                                       │
│  │   layout.ts   │  │    path.ts    │                                       │
│  │               │  │               │                                       │
│  │ gridLayout()  │  │ arrayPath()   │                                       │
│  │ listLayout()  │  │ objectPath()  │                                       │
│  │ splitLayout() │  │ pathDepth()   │                                       │
│  └───────────────┘  └───────────────┘                                       │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Module Dependency Graph

```mermaid
graph LR
    index[index.ts] --> types[types.ts]
    index --> infer[infer.ts]
    index --> registry[registry.ts]
    index --> dispatch[dispatch.ts]
    index --> resolve[resolve.ts]
    index --> layout[layout.ts]
    index --> path[path.ts]

    infer --> types
    registry --> types
    dispatch --> types
    dispatch --> registry
    dispatch --> infer
    dispatch --> path
    resolve --> types
    layout --> types

    style index fill:#4CAF50,color:#fff
    style types fill:#2196F3,color:#fff
```

## Installation

```bash
npm install @mark1russell7/splay
```

Or with pnpm:

```bash
pnpm add @mark1russell7/splay
```

Node.js 22 or later, or any modern browser (the package is ESM only).

## Core Concepts

### 1. Type Inference

Every value has a type. Splay infers it automatically or you can tag values with custom types.

```typescript
import { inferType, TYPE_SYMBOL } from "@mark1russell7/splay";

// Built-in types
inferType(null);           // "null"
inferType(undefined);      // "undefined"
inferType("hello");        // "string"
inferType(42);             // "number"
inferType(true);           // "boolean"
inferType([1, 2, 3]);      // "array"
inferType({ a: 1 });       // "object"
inferType(new Date());     // "date"
inferType(() => {});       // "function"

// Custom types via TYPE_SYMBOL
const user = {
  [TYPE_SYMBOL]: "user",
  name: "Alice",
  email: "alice@example.com"
};
inferType(user);           // "user"
```

**Type Inference Rules:**
1. `null` → "null"
2. `undefined` → "undefined"
3. Functions → "function"
4. Primitives → native type ("string", "number", "boolean")
5. Objects with `TYPE_SYMBOL` → custom type string
6. Arrays → "array"
7. Date objects → "date"
8. Plain objects → "object"

### 2. Registry

Register viewer factories for each type. Factories receive a `RenderContext` and return your framework's output type.

```typescript
import { createRegistry, type RenderContext } from "@mark1russell7/splay";

// Create a registry (generic over output type)
const registry = createRegistry<string>();

// Register viewers for primitive types
registry.register("string", (ctx: RenderContext) => `"${ctx.data}"`);
registry.register("number", (ctx: RenderContext) => String(ctx.data));
registry.register("boolean", (ctx: RenderContext) => String(ctx.data));
registry.register("null", (ctx: RenderContext) => "null");

// Register recursive viewer for arrays
registry.register("array", (ctx: RenderContext) => {
  const arr = ctx.data as unknown[];
  const items = arr.map((item, i) =>
    ctx.render(item, ctx.size, `${ctx.path}[${i}]`)
  );
  return `[${items.join(", ")}]`;
});

// Register custom type viewer
registry.register("user", (ctx: RenderContext) => {
  const user = ctx.data as { name: string; email: string };
  return `User(${user.name}, ${user.email})`;
});

// Check if type is registered
if (registry.has("user")) {
  console.log("User viewer registered!");
}

// Get viewer factory
const viewer = registry.get("string");
```

### 3. Dispatch

The recursive dispatch algorithm: infer type → lookup factory → execute → recurse.

```typescript
import { dispatch } from "@mark1russell7/splay";

const myData = {
  name: "Alice",
  age: 30,
  tags: ["developer", "designer"]
};

const result = dispatch(
  myData,                              // data to render
  { width: 400, height: 300 },        // available size
  "$",                                 // path (root)
  {
    registry,                          // type registry
    fallback: (type, data) =>          // fallback for unknown types
      `<unknown type: ${type}>`
  }
);

console.log(result);
// Output depends on registered viewers
```

**Dispatch Algorithm:**
1. Infer the data type using `inferType()`
2. Lookup viewer factory in registry using `registry.get(type)`
3. If not found, call fallback or return undefined
4. Create `RenderContext` with data, size, path, depth, and recursive render function
5. Execute factory with context
6. Factory may call `ctx.render()` to recursively dispatch nested data
7. Return output

### 4. Async Resolution

Handle dynamic/async values with `resolve()`.

```typescript
import { resolve, isDynamic, type DynamicValue, type ResolveContext } from "@mark1russell7/splay";

// Static value
const staticValue: DynamicValue<User> = { name: "Alice", age: 30 };

// Async value (function returning promise)
const asyncValue: DynamicValue<User> = async (ctx: ResolveContext) => {
  const response = await fetch(`/api/users/${ctx.userId}`);
  return response.json();
};

// Dynamic value (function returning static data)
const dynamicValue: DynamicValue<User> = (ctx: ResolveContext) => {
  return ctx.currentUser;
};

// Check if value needs resolution
if (isDynamic(asyncValue)) {
  console.log("Value is dynamic/async");
}

// Resolve value with context
const context: ResolveContext = {
  userId: "123",
  api: myApiClient,
  currentUser: { name: "Bob", age: 25 }
};

const user = await resolve(asyncValue, context);
console.log(user); // { name: "...", age: ... }

// Resolve static value (returns immediately)
const staticUser = await resolve(staticValue);
console.log(staticUser); // { name: "Alice", age: 30 }
```

**Use Cases:**
- Fetch data from APIs based on context
- Lazy-load configuration
- Compute values based on runtime context
- Inject dependencies (theme, locale, permissions)

### 5. Layout Math

Pure functions for computing item positions in containers.

```typescript
import { gridLayout, listLayout, splitLayout, type LayoutItem } from "@mark1russell7/splay";

// Grid Layout: items in columns with fixed row height
const container = { width: 400, height: 300 };
const items = gridLayout(
  container,    // container size
  10,          // item count
  2,           // columns
  40           // row height
);

// Returns array of LayoutItem:
// [
//   { index: 0, pos: { x: 0, y: 0 }, size: { width: 200, height: 40 } },
//   { index: 1, pos: { x: 200, y: 0 }, size: { width: 200, height: 40 } },
//   { index: 2, pos: { x: 0, y: 40 }, size: { width: 200, height: 40 } },
//   ...
// ]

// List Layout: vertical stack with fixed item height
const rows = listLayout(
  { width: 400, height: 300 },
  5,     // item count
  30     // item height
);
// [
//   { index: 0, pos: { x: 0, y: 0 }, size: { width: 400, height: 30 } },
//   { index: 1, pos: { x: 0, y: 30 }, size: { width: 400, height: 30 } },
//   ...
// ]

// Split Layout: horizontal split at ratio
const { left, right } = splitLayout(
  { width: 400, height: 300 },
  0.3  // 30% left, 70% right
);
// left:  { width: 120, height: 300 }
// right: { width: 280, height: 300 }
```

**Layout Utilities:**
- `gridLayout`: Arrange items in a grid with N columns
- `listLayout`: Stack items vertically
- `splitLayout`: Split container into left/right panels

### 6. Path Helpers

Build paths for nested data.

```typescript
import { arrayPath, objectPath, pathDepth } from "@mark1russell7/splay";

// Build array element path
arrayPath("$", 0);              // "$[0]"
arrayPath("$.users", 2);        // "$.users[2]"

// Build object property path
objectPath("$", "name");         // "$.name"
objectPath("$.user", "email");   // "$.user.email"
objectPath("$", "example.com");  // "$['example.com']" (a key with ".", "[" or "]")

// Compute path depth
pathDepth("$");                  // 1
pathDepth("$.users");            // 2
pathDepth("$.users[0]");         // 2 (arrays don't increase depth)
pathDepth("$.users[0].name");    // 3
pathDepth("$['example.com']");   // 2 (a quoted key is one level)
```

**Path Format:**
- Root: `"$"`
- Object properties: `"$.prop.nested"`
- Array elements: `"$[0]"` or `"$.arr[0]"`
- Keys with `.`, `[` or `]`: `"$['a.b']"`. A backslash escapes `'` and `\` in the key.

### 7. Data Shapes

The entry `@mark1russell7/splay/shapes` names the kinds of data that charts and documents hold. A shape has parts. A part is an array of rows, and each row has typed fields with a role. A viewer declares the shapes that it accepts, so one chart plugs into each data set of that shape.

```typescript
import { createRegistry, dispatch } from "@mark1russell7/splay";
import { checkShape, shapeById, shapeErrorText, shapeTables, shapeType, shaped, viewersOf } from "@mark1russell7/splay/shapes";

const shape = shapeById("time-series")!;
const result = checkShape(shape, { points: [{ time: "2026-12-01T00:00:00Z", value: 3 }, { time: 0, value: "4" }] });
if (result.tag === "err") shapeErrorText(result.error); // "$.points[1].value: expected number, found string"

// A shape is also a type of the registry.
const registry = createRegistry<string>();
registry.register(shapeType("categories"), (ctx) => `bars of ${(ctx.data as { items: unknown[] }).items.length}`);
dispatch(shaped("categories", { items: [{ name: "a", value: 1 }] }), { width: 300, height: 100 }, "$", { registry });

// The viewers that accept a shape: the viewers that name it, then the viewers that accept each shape ("*").
viewersOf([{ id: "table", title: "Table", accepts: ["*"] }, { id: "bars", title: "Bars", accepts: ["categories"] }], "categories");

// The data as text tables, for a person who does not see the picture.
const page = checkShape(shapeById("page")!, { pages: [{ title: "The guide", address: "https://example.com/guide" }] });
if (page.tag === "ok") shapeTables(shapeById("page")!, page.value);
// [{ caption: "Page", head: ["Title", "Address", "Text"], rows: [["The guide", "https://example.com/guide", ""]] }]
```

**The shapes:**

| Id | Parts and fields |
| --- | --- |
| `time-series` | `points`: `time`, `value`, `series?` |
| `categories` | `items`: `name`, `value` |
| `distribution` | `values`: `value` |
| `graph` | `nodes`: `id`, `label?`. `edges`: `source` and `target` (ids of nodes), `weight?` |
| `tree` | `nodes`: `id`, `parent?` (an id of a node, with no cycle), `label?`, `value?` |
| `table` | `rows`: any fields |
| `lanes` | `spans`: `lane`, `start`, `end` (not before `start`), `label?` |
| `flow` | `links`: `source`, `target`, `amount` (0 or more) |
| `matrix` | `cells`: `row`, `column`, `value` |
| `places` | `places`: `point` (`{ lat, lon }` of WGS84), `value?`, `label?` |
| `sequence` | `items`: `title`, `at?`, `state?`. The order of the rows is the order of the sequence |
| `figures` | `figures` (1 to 6 rows): `label`, `value`, `unit?`, `lo?`, `hi?` (not below `lo`), `tone?` |
| `options` | `options`: `id`, `title`, `summary?`. `measures?`: `option` (an id of an option), `name`, `value`, `unit?`, `lo?`, `hi?`. `recommended?` (at most 1 row): `option` |
| `text` | `text` (1 row): `text`. A viewer shows it as text and not as HTML |
| `board` | `layers` (1 or more rows): `id`, `name`, `hidden?`, `locked?`. `shapes`: `id`, `layer` (an id of a layer), `kind` (`box`, `note`, `text`, `arrow` or `image`), and the fields of that kind |
| `room` | `scenes` (1 row): a scene with `schema`, `room`, `objects?` and `layers?`, or a room with `schema`, `unit`, `height`, `wallThickness`, `walls`, `openings?` and `floors?` |
| `geo-map` | `layers`: `id`, `features` (GeoJSON), `style`, `source` (with a title and a license), `legend?`, `filter?`, `label?`, `simplifyMm?` |
| `page` | `pages` (1 row): `title`, and `address` or `text`, but not the two. An address is an `http` or `https` URL, or a path from the root |

**The documents:** The shapes `board`, `room`, `geo-map` and `page` have nested values, so each one has a JSON Schema in its field `schema`. The form of the first three comes from `@mark1russell7/board`, `@mark1russell7/room-view` and `@mark1russell7/cartography`. This package does not import them. The schema does not repeat their limits, for example the largest count of shapes. It also does not check an id inside a nested value, for example the shape at the end of an arrow. The reader of each package checks these.

**The check:** `checkShape` gives a `Result` of `@mark1russell7/optional`. The rows of the result have their read values: a time is a number of milliseconds, and an absent optional field is gone. The error names the path of the first bad field. The check also finds a duplicate id, a ref to a missing row and a cycle of parents. A part can limit the count of its rows with `minRows` and `maxRows`. `checkShapeDefinition` checks a shape that comes from a JSON file.

**The JSON Schema:** A shape can have the field `schema`, a JSON Schema of draft 2020-12 for all of its data. `checkShape` checks the read rows against it after the fields. A field of the kind `json` holds a nested value, and the schema tells its form.

**The text tables:** `shapeTables(shape, data)` gives a list of tables, each with a `caption`, a `head` and `rows` of texts. The four documents have their own tables. Each other shape gives one table for each part. The cells are plain texts from the data, so a host that writes HTML escapes them.

**The names:** A part and a field cannot have the name `__proto__`, `constructor` or `prototype`. The names of a shape become the keys of the records of its data, and a write of such a key can change the prototype of a record. `checkShapeDefinition`, `checkShape` and `checkBinding` refuse these names, with the path of the name.

The root entry keeps zero dependencies. The entry `/shapes` uses `@mark1russell7/optional`.

### 8. Bindings

The entry `@mark1russell7/splay/bind` connects a source of rows to a shape with data, and not with code. A binding names a source, a shape and the source field for each field of the shape. One binding draws in each viewer that accepts the shape, so no code knows a pair of a source and a viewer.

```typescript
import { bindErrorText, bindLive, bindRows, checkBinding, proposeBindings, type Binding, type SourceAdapters } from "@mark1russell7/splay/bind";
import { viewersOf } from "@mark1russell7/splay/shapes";

const binding: Binding = {
  source: { kind: "collection", name: "costs", args: { team: { $state: "team" } } },
  shape: "time-series",
  map: { points: { from: "rows", fields: { time: "day", value: "cost" } } },
};
checkBinding(binding).tag; // "ok"

// The output of the source becomes the data of the shape, after the check.
const bound = bindRows(binding, { rows: [{ day: "2026-12-01T00:00:00Z", cost: 12 }, { day: "2026-12-02T00:00:00Z", cost: "13" }] });
if (bound.tag === "err") bindErrorText(bound.error); // '$.points[1].value (source field "cost"): expected number, found string'

// The fields of a source give the bindings that are possible, the best fit first.
proposeBindings([{ name: "day", kind: "time", role: "time" }, { name: "cost", kind: "number", role: "measure" }])[0]?.map;
// { points: { fields: { time: "day", value: "cost" } } }

// A list with the hint "many" gets no shape of one row. A schema with two lists fills a shape with two parts.
proposeBindings({
  lists: [
    { from: "nodes", rows: "many", fields: [{ name: "id", kind: "text", role: "id" }] },
    { from: "edges", rows: "many", fields: [{ name: "from", kind: "text", role: "ref" }, { name: "to", kind: "text", role: "ref" }] },
  ],
}).find((p) => p.shape === "graph")?.map;
// { nodes: { from: "nodes", fields: { id: "id" } }, edges: { from: "edges", fields: { source: "from", target: "to" } } }

// The host gives one adapter for each kind of source. bindLive follows the source, and gives each change.
const adapters: SourceAdapters = {
  collection: {
    read: ({ name, args }) => store.read(name, args),
    subscribe: ({ name, args }, emit, fail) => store.watch(name, args, emit, fail),
  },
};
const stop = bindLive(binding, adapters, { state: { team: "web" } }, (result) => {
  if (result.tag === "err") return showError(bindErrorText(result.error));
  for (const viewer of viewersOf(viewers, result.value.shape.id)) viewer.draw(result.value.data);
});
stop();
```

**The binding:**

| Field | What it holds |
| --- | --- |
| `source` | `{ kind, name, args? }`. The kind names the adapter of the host. An argument is a JSON literal, `{ $state: name }` or `{ $event: name }` |
| `shape` | The id of a shape |
| `map` | For each part of the shape: `from?`, the key of the rows in the output, `fields`, the source field for each field of the part, and `paths?`, the path of a nested value for a field with no name in `fields` |
| `steps?` | The steps, in their order. Each step has a `program`, a row `limit`, and the optional `budgetMs` and `part` |

**The functions:**

| Function | What it does |
| --- | --- |
| `checkBinding(definition, shapes?)` | It checks a binding document. The error names the path of the first bad field |
| `bindRows(binding, output, options?)` | It finds the rows of each part, runs the steps, maps each row and checks the data against the shape |
| `bindErrorText(error)` | It gives the text of a bind error for a person |
| `proposeBindings(source, shapes?)` | It gives the bindings that the lists of a source can fill, with a score. The best fit comes first |
| `resolveArgs(args, values?)` | It gives the arguments of a source with the value of each reference |
| `bindOnce(binding, adapters, options?)` | It reads the source one time through the adapter of its kind, then does `bindRows` |
| `bindLive(binding, adapters, options, onResult)` | It follows the source, and calls `onResult` for each output. It gives the function that stops the follow |

**The source:** The entry names no kind of source. The host writes one adapter for each kind that it has, for example a collection, a saved query or a topic of events. An adapter has a `read`, and a `subscribe` when the source is live. An argument holds no expression: a reference reads one field of the page state or of the event.

**The map:** The name of a source field is one key of a row. A dot does not split it. A nested value has a path in `paths`, a JSON Pointer: `{ fields: { time: "day" }, paths: { value: "/cost/usd" } }` reads the field `usd` of the record `cost`. A field has a name or a path, and not the two. A record in the place of an array is one row, so a source can give one record by its id.

**The proposals:** The source of `proposeBindings` is the fields of one list of rows, one list `{ from?, rows?, fields }`, or a schema `{ lists }`. The hint `rows` is `one` or `many`. A list of many rows fills no part of one row, for example the shape `text`. A shape with a JSON Schema gets no proposal, because the fields of a source do not tell the form of a nested value. A person can write a binding for it.

A source field with a `path` goes into the `paths` of the map. Each part of a proposal takes a different list, so a schema with a list of nodes and a list of edges gives a `graph`.

**The steps:** A step is a program as data, for example a filter. The entry `/bind` has no program language: the option `runStep` of the host runs each step. The entry `/bind-query` gives a runner for the queries of `query/1`. A step runs on the source rows of its part before the map, so its program reads the fields of the source. `bindRows` cuts the rows of a step to its `limit`, and `cuts` of the result names each cut.

**The errors:** A `BindError` has a `stage`: `binding`, `args`, `source`, `step` or `shape`. An error of the stage `shape` names the path in the data of the shape. It also names the source field or the path of the bad value.

The entry `/bind` uses `@mark1russell7/optional`, as the entry `/shapes` does.

#### Query steps

The entry `@mark1russell7/splay/bind-query` gives a step runner for the query language `query/1` of `@mark1russell7/coeval`. The program of a step has the columns of the source rows, and a query over the table `rows`. A condition can read a field of the page state with `{ $state: name }`.

```typescript
import { bindOnce } from "@mark1russell7/splay/bind";
import { checkQueryStep, queryProblemsText, queryStep } from "@mark1russell7/splay/bind-query";
import * as filters from "@procedures/client/query";

const program = {
  columns: [{ name: "team", type: "text" }, { name: "cost", type: "number" }],
  query: {
    format: "query/1",
    from: { table: "rows" },
    where: { "rows.team": { $eq: { $state: "team" } } },
    order: [{ column: "rows.cost", direction: "desc" }],
  },
};

// The check needs no rows. It gives the columns of the result for the map of the binding.
const checked = checkQueryStep(program, filters);
if (checked.tag === "err") queryProblemsText(checked.error);

const runStep = queryStep({ filters });
await bindOnce({ ...binding, steps: [{ program, limit: 100, budgetMs: 50 }] }, adapters, { runStep, state: { team: null } });
```

- **The page state:** A field with the value `null` removes its condition, so a page with nothing picked shows each row. A field that the state does not have is an error of the stage `step`.
- **The columns:** A column names one key of each row, with letters, digits and `_`. A result column has no prefix `rows.`, and a cell with no value has no field. A computed column takes a name that no input column has.
- **The limits:** The clock stops a query after `budgetMs` of the step. The evaluator stops a query with more than 10,000 rows.
- **The telemetry:** Each evaluation makes the span `coeval.query.evaluate`. It has counts, and no name or value of a row.

The entry needs the optional peer dependency `@mark1russell7/coeval`. The filter language is an input: give the module `@procedures/client/query`.

#### Live sources

The entry `@mark1russell7/splay/bind-live` gives the source kind `live`: a part follows the rows of a table. The config is data, and `liveBinding` makes a checked binding from it.

```typescript
import { bindLive } from "@mark1russell7/splay/bind";
import { liveAdapter, liveBinding, pageApiOpen } from "@mark1russell7/splay/bind-live";

const tasks = liveBinding({
  table: "tasks",
  where: [{ field: "site", op: "==", value: { $state: "site" } }],
  order: { field: "due", direction: "desc" },
  limit: 20,
  transport: "auto", // a WebSocket, then an HTTP stream, then a poll
  shape: "table",
  map: { rows: { fields: {} } },
});

// `db` has collection(path).where().orderBy().limit().onSnapshot(next, error).
const adapters = { live: liveAdapter(pageApiOpen(db)) };
if (tasks.tag === "ok") bindLive(tasks.value, adapters, { state: { site: null } }, draw);
```

- **The conditions:** The operators are the ones of the page API: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not-in`, `array-contains` and `array-contains-any`. A reference with the value `null` removes its condition.
- **The host:** `liveAdapter` takes one function, `LiveOpen`. It follows a query and gives all its rows after each change. This entry opens no connection. `transports` of the query is the order in which the host tries them.
- **The page API:** `pageApiOpen` makes this function from an object with `collection`. A row has the id of its document in the field `id`. The page API selects its transport, so use `auto`.
- **The checks:** `liveBinding` names the path of a bad field in the binding. `checkLiveSource` checks the source of a stored binding.

#### Live parts

The entry `@mark1russell7/splay/live` puts a component into an element and gives it each new answer of an operation. The config is data. The host gives one function that subscribes, and the component has no code for it.

```typescript
import { liveSources, mountLive, type LivePartConfig } from "@mark1russell7/splay/live";

// A page document can store this config: it is data.
const config: LivePartConfig = {
  source: "work",
  operation: "tasks.list",
  input: { team: { $state: "team" }, done: false },
  path: "/page",
  loading: { text: "Loading" },
  failed: { text: "The tasks are not available" },
  empty: { text: "No tasks" },
};

// The host writes this function one time. `channel` is its push channel.
const sources = liveSources((source, operation, input, listener) => channel.follow({ source, operation, input }, listener.value, listener.error));

const part = mountLive(el, mount, config, { sources, name: "task-list", values: { team: "core" } });
part.update({ values: { team: "docs" } }); // the old tasks stay until the new ones come
part.destroy(); // the last part with an input ends its subscription
```

| Field of the config | Meaning |
| --- | --- |
| `source`, `operation` | The name of a source of the host, and its operation |
| `input?` | A JSON value. `{ $state: "team" }` in it is the value `team` of the page |
| `path?` | The path of the value in the answer, as a JSON Pointer |
| `loading?`, `failed?`, `empty?` | What the part shows with no value: `{ text }`, or `{ rows }` for the component |

- **The check:** `checkLivePart` checks a stored config and names the path of a bad field. `LIVE_PART_SCHEMA` is the same rule as a JSON Schema.
- **The states:** A part is `idle`, `loading`, `live`, `stale` or `failed`. The attribute `data-live` of the element has the state. An error keeps the last good value and makes it `stale`. While the page has no value for the input, the part is `idle`.
- **The sources:** Parts with the same source, operation and input share one subscription. The last part that leaves ends it. The entry starts no request and no timer, so the host does each new try after a cut.
- **A new input:** The old subscription stays open until the new one has its first answer, so the view does not flash empty. A late answer of an old input does nothing.
- **The rows:** Give `read` a function that checks the value, for example with `checkShape` or `bindRows`. A refused value keeps the last good one.
- **Your own view:** `sources.follow` gives each state to a function, with no element. `stepLive` and `joinLive` are the pure state machine.
- **The telemetry:** With `telemetry` in `liveSources`, each subscription gives the span `splay.live subscribe` and a point of the histogram `splay.live.wait.duration`. The counter `splay.live.events` counts the events. No record has the input or a value.

The entry `/bind-live` is different: it is a source kind for the rows of a table, in a binding to a shape.

### 9. The Catalog

The entry `@mark1russell7/splay/catalog` holds a catalog of view components. Pages and replies pick a component from it. A component is one record and one module. The record is plain data: it has no function.

```typescript
import { checkCatalog, list, rank, resolveMajor, validate, type ComponentRecord } from "@mark1russell7/splay/catalog";

const timeline: ComponentRecord = {
  id: "timeline",
  version: "1.2.0",
  kind: "sequence",
  places: ["reply", "page"],
  title: "Timeline",
  hint: "What happens when: a plan, a history or a rollout.",
  icon: ["M1 7 H17", "M3 4 V10 M9 4 V10 M15 4 V10"],
  layer: "reply",
  order: 10,
  accepts: [{ shape: "sequence", min: 1, max: 50 }],
  props: { type: "object", properties: { title: { type: "string" } } },
  actions: [{ event: "pick", payload: { type: "object", properties: { index: { type: "integer" } } }, says: "The reader picks one row." }],
  module: { href: "/shared/components/timeline.js", export: "mount" },
  fits: [{ words: ["plan", "when", "schedule"], weight: 2 }],
  preview: { props: { title: "Plan" }, rows: { items: [{ title: "Order" }, { title: "Ship" }] } },
  tests: { fit: [{ props: {}, rows: { items: [{ title: "One step" }] } }], misfit: [{ props: {}, rows: { items: [{}] }, field: "/rows/items/0/title" }] },
};

checkCatalog([timeline]).tag; // "ok"
checkCatalog([{ ...timeline, module: { href: "https://example.com/x.js", export: "mount" } }]);
// { tag: "err", error: [{ pointer: "/0/module/href", words: "expected a path under /shared/ with no . or .. segment, no query and no origin" }] }

list([timeline], { place: "reply" }); // the records, by order and then by id
rank([timeline], { rows: { items: [{ title: "a" }] }, words: ["plan"] }); // [{ id: "timeline", score: 3, reasons: [...] }]
validate([timeline], "timeline", { title: 3 }, { items: [] }); // problems at "/props/title" and "/rows/items"
resolveMajor([timeline], "timeline@1", { title: "Plan" }); // the module and the props for a block that names a major
```

**The record (version 1):**

| Field | What it holds |
| --- | --- |
| `id`, `version` | The id, and the SemVer of the record. A breaking change of the props raises the MAJOR |
| `kind`, `places`, `layer`, `order` | The kind of the view, the places that list it, its layer, and its order in a list |
| `title`, `hint`, `icon` | The name on a chip, one line about it, and SVG path data |
| `accepts` | The shapes of the registry of `/shapes`. `min` and `max` limit the rows of the first part. An empty list takes no data |
| `props` | The JSON Schema (draft 2020-12) of the options of the view |
| `actions` | The events that the component emits, each with the JSON Schema of its payload and one sentence |
| `module` | `{ href, export }`. The `href` is a path under `/shared/`. The export is a `Mount` |
| `text?` | `{ href, export }` of a pure function that gives the words of the component for a search |
| `fits` | Lists of fit words, each with a weight |
| `reply?` | `{ field, step }`, only with the place `reply` |
| `preview`, `tests` | One sample input, and the `fit` and `misfit` fixtures of the generic test |
| `majors?`, `migrations?` | The modules of older majors, and the migrations of their props |

**The functions:**

| Function | What it does |
| --- | --- |
| `checkRecord(record, shapes?)` | It checks a record, and gives each problem with its JSON Pointer |
| `checkCatalog(catalog, shapes?)` | It checks each record, and refuses two records with one id |
| `list(catalog, { place?, kind?, shape? })` | It gives the records that match, in catalog order: the field `order`, then the id |
| `describe(catalog, id)` | It gives the record, its props schema, its module address and its preview |
| `rank(catalog, { rows?, shapes?, words?, place? }, shapes?)` | It gives the ids with a score and the reasons, the best first |
| `validate(catalog, id, props, rows?, shapes?)` | It checks the props and the rows, and gives each problem with its JSON Pointer |
| `schemaFields(schema)` | It gives the fields of a JSON Schema as a flat list, for a table of the options of a component |
| `unknownFields(value, schema)` | It names each field of a value that its JSON Schema does not name, with its place |
| `recordsOf(entries, { order?, fill })` | It makes records from short entries |
| `bareRecord(record)` | It gives a record without the fields that a host added |
| `checkRecordTests(record, shapes?)` | It runs the `fit` and `misfit` fixtures of a record |
| `resolveMajor(catalog, ref, props)` | It gives the module and the props for a block that names `id` or `id@major` |
| `wordsOf(record, load, props, rows?)` | It loads the function of the field `text` and gives its words |

**Many small parts:** A kit gives each part as a short entry. `recordsOf` adds the fields that the entry leaves out. The order of the entries is the order of the records.

```typescript
const parts = recordsOf(
  [
    { id: "kit.stat", hint: "One number with its name." },
    { id: "kit.meter", hint: "A share of a whole.", fits: [{ words: ["share", "percent"], weight: 2 }] },
  ],
  { order: 100, fill: ({ id }) => ({ places: ["page"], module: { href: `/shared/kit/${id.slice(4)}.js`, export: "mount" } }) },
);
checkCatalog(parts.map(bareRecord)).tag; // "ok"
```

**A page with a kit:** The entry `@mark1russell7/splay/records` has `recordsOf`, `bareRecord`, `schemaFields` and `unknownFields` in one file that imports nothing. A page that needs no check and no rank loads it in place of `/catalog`.

**The record check:** The check refuses a function and each other value that JSON cannot hold. It also refuses an `href` outside `/shared/` and a shape that is not in the registry. A bad version and a bad props schema fail too. It refuses a field that version 1 does not have, for example `static`. The preview must pass `validate`.

**The rank:** A fit list adds its weight when the question has one of its words. With `rows` or `shapes`, only a record with a fit is a candidate. The data must fit one of its shapes, within its counts. That fit adds `SHAPE_SCORE`. Records of an equal score keep the catalog order.

**The validation:** The props go through the JSON Schema of the record. The rows go through the check of each accepted shape and its counts. One shape that passes is enough. A problem names its field, for example `/props/slots` or `/rows/points/1/value`.

**An older major:** A block names `id@major`. The major of the record uses the module of the record. An older major in `majors` uses its kept module, with its props schema. Else a migration of that major changes a copy of the props. Its steps are `add`, `remove` and `move` of JSON Patch. Else the result is a problem.

**The mount contract:** The export that `module` names is a `Mount`. A host gives it an element and the input. The function draws at once, and it gives `update` and `destroy`. A mount with no `destroy` fails the type check.

```typescript
import type { Mount } from "@mark1russell7/splay/catalog";

export const mount: Mount<{ title?: string }, { items: { title: string }[] }, HTMLElement> = (el, { props, rows, emit, theme }) => {
  const list = el.appendChild(document.createElement("ul"));
  list.style.colorScheme = theme;
  list.addEventListener("click", () => emit("pick", { index: 0 }));
  const show = (data: typeof rows, label: string | undefined): void => {
    list.title = label ?? "";
    list.replaceChildren(...(data?.items ?? []).map((item) => Object.assign(document.createElement("li"), { textContent: item.title })));
  };
  show(rows, props?.title);
  return { update: (data, next) => show(data, next?.title), destroy: () => list.remove() };
};
```

| Input | What the host gives |
| --- | --- |
| `props`, `rows` | The props of the block and the data of a shape |
| `emit(event, payload)` | The function that gets the events of `actions` |
| `theme` | `light` or `dark` |
| `logger?` | A logger with `warn(message, attributes)` |
| `telemetry?` | An OpenTelemetry `tracer` and `meter` |

The third type parameter is the type of the element. The entry needs no DOM types, so the default is `unknown`, and a module that needs an element names it.

The browser runtime of `@mark1russell7/render-page` has a different contract today: it gives a shadow root and `data`, and it takes `unmount`. A module of that runtime is not a `Mount`.

**A component as a custom element:** The entry `@mark1russell7/splay/element` gives a component a tag. Each page and each framework can then use the tag.

```typescript
import { defineMount } from "@mark1russell7/splay/element";

defineMount(window, "x-list", mount);
const el = Object.assign(document.createElement("x-list"), { rows: { items: [{ title: "Order" }] } });
el.addEventListener("pick", (event) => console.log(event.detail));
document.body.append(el);
```

- The properties `props` and `rows` take values. The attributes `props` and `rows` take JSON. The last write wins.
- Many writes in one task give one `update`. A move of the element in the page keeps the component.
- The attribute `theme` is `light` or `dark`. With no attribute, the option `theme` gives the theme of the page.
- Each event of the component is an event of the element with the same name. Its `detail` is the payload.
- A component that fails leaves the element empty. The element gives the event `mount-error` with `{ phase, error }`.
- The component draws into the element itself, so the styles of the page apply. Write the element with no children.
- A tag has one component. To show two versions side by side, give each version its own tag.

**A component in React:** The entry `@mark1russell7/splay/react` makes a React component. The host gives its own React, so splay does not depend on React.

```tsx
import * as React from "react";
import { mountComponent } from "@mark1russell7/splay/react";

const List = mountComponent(React, mount, { name: "List" });
const page = <List theme="dark" rows={rows} onEvent={(event, payload) => console.log(event, payload)} />;
```

A new object in `props` or `rows` gives one `update`, so keep an object when its values are the same. A failed mount or update goes to `onFailure`. With no `onFailure`, it goes to the nearest error boundary.

In the two entries, a new theme starts the component again, because the contract gives the theme at the mount only. With `telemetry`, each step gives a span `splay.component <step>` and a point of the histogram `splay.component.duration`. The step is `mount`, `update` or `destroy`, and `error.type` names the error of a step that failed.

**The words:** A record holds no function, so the field `text` names one. The function is a `TextFunction`: it takes the props and the rows and gives a list of texts. It needs no DOM, so a search can start it in Node.js. `wordsOf` takes the load function of the host. A record with no field `text` gives no words. A failed load or a bad result gives a problem, and the promise does not reject.

```typescript
import { wordsOf } from "@mark1russell7/splay/catalog";

const searched: ComponentRecord = { ...timeline, text: { href: "/shared/components/timeline-words.js", export: "words" } };
await wordsOf(searched, (href) => import(base + href), { title: "Plan" }, { items: [{ title: "Order" }] });
// { tag: "ok", value: [...] }
```

**The control records:** A button, a field or a toggle of a design kit is a class. It mounts no view of data, so it has its own kind of record. A gate can then read a page as its parts, hold the rules and add the costs.

```typescript
import { checkControls, costOfControls, type ControlRecord } from "@mark1russell7/splay/catalog";

const button: ControlRecord = {
  id: "button",
  class: "k-btn",
  size: "md",
  use: "Each action that is not the main action.",
  rules: ["state-in-control"],
  shows: ["action", "state"],
  state: ["aria-pressed", "disabled"],
  cost: { cssBytes: 400, scriptBytes: 0, renderMs: 0.2 },
};

checkControls([button]).tag; // "ok"
costOfControls([button], { button: 10 }); // { cssBytes: 400, scriptBytes: 0, renderMs: 2, unmeasured: [] }
```

| Field | What it holds |
| --- | --- |
| `id`, `class` | The id of the part, and the one class that makes an element this part |
| `size`, `kind?` | The size step (`md`, `sm` or `text`), and the kind that the class gives, for example `primary` |
| `needs?` | The ids of the parts that this part changes. The class of one of them is on the same element |
| `use`, `rules` | When a page uses the part, and the ids of its composition rules in `CONTROL_RULES` |
| `shows`, `state` | The facts that the part shows, and the attributes that show its state |
| `module?` | `{ href, export }` of the script that makes the part. A part with no module is only a class |
| `cost?` | `{ cssBytes, scriptBytes, renderMs? }`. A tool of the host measures it. `renderMs` is the time to draw one control |

`checkControls` refuses two records with one id or one class, and a part that needs an absent part. A host with its own rules gives them as the second argument. In `costOfControls`, the bytes of a part and of a shared module count one time. The render time counts for each control. `unmeasured` names the used parts with no render time.

The entry `/catalog` uses the entry `/schema` of `@mark1russell7/optional` for each JSON Schema. It has no JSON Schema code of its own.

### 10. Chart Documents

The entry `@mark1russell7/splay/chart` holds a chart as data, in the format `chart/1`. A chart of a table and a chart of a page are the same kind of document. The entry draws nothing and runs no formula.

```ts
import { chartOfChoice, checkChart, choiceOfChart, proposeCharts, type ChartDoc } from "@mark1russell7/splay/chart";

const chart: ChartDoc = {
  format: "chart/1",
  title: "Cost by day",
  bind: { source: { kind: "query", name: "costs" }, shape: "time-series", map: { points: { fields: { time: "day", value: "cost per run" } } } },
  compute: [{ name: "cost per run", program: { tag: "app", op: "divide", args: [{ tag: "ref", path: ["cost"] }, { tag: "ref", path: ["runs"] }] } }],
  view: { viewer: "chart.line", options: { unit: "USD" } },
  limits: [{ value: 100, label: "Budget" }],
};

const checked = checkChart(chart, { catalog });
// With an error, checked.error.path names the first bad field, for example ["view", "options", "unit"].
```

**The fields:**

- `bind` is a binding of the entry `/bind`. `checkBinding` checks it.
- `compute` holds the formula columns. Each column has a name and a program as JSON data, for example a Vex program. The host runs the program on each source row. A field of the binding can name the column.
- `view` names the viewer, a component of the catalog, and its options. With a catalog, `checkChart` checks that the viewer accepts the shape of the binding, and that its JSON Schema accepts the options.
- `limits` holds the limit lines. Each line has a finite value and a label. An alert can use the same value.

**The check:** `checkChart` gives a `Result`. The error names the path of the first bad field, as the entry `/read` of `@mark1russell7/optional` does.

**The proposals:** `proposeCharts(source, fields, catalog)` gives a chart for each binding of `proposeBindings` and each chart viewer of the catalog that accepts its shape. Each proposal passes `checkChart`.

**The older choices:** `chartOfChoice(choice, source)` changes an older chart choice into a chart document. A choice is plain JSON: `kind` (`bars` or `line`), `shape`, `x`, `y` and `series`. `choiceOfChart` gives the same choice back, so the change keeps each value.

The entry `/chart` uses `@mark1russell7/optional`, as the entry `/bind` does. It does no I/O.

**The viewers:** The entry `@mark1russell7/splay/chart-viewers` has the records of the viewers `chart.line`, `chart.bars`, `chart.lanes`, `chart.matrix` and `chart.ranges`. The host draws them, and names the module of each one that it has. A viewer with no module has no record.

```ts
import { chartViewers } from "@mark1russell7/splay/chart-viewers";

const catalog = chartViewers({
  "chart.line": { href: "/shared/charts.js", export: "lineMount" },
  "chart.bars": { href: "/shared/charts.js", export: "barsMount" },
});
```

### 11. The Kit

The entry `@mark1russell7/splay/kit` has the controls of a page, with no framework: a toggle, a choice in place of a dropdown and the drag with one pointer. It also gives the element builders of the entry `/dom`.

```ts
import { KIT_COMPONENTS, choiceNodes, dragFrom, h, toggle } from "@mark1russell7/splay/kit";

const row = toggle({ label: "Notifications", on: false, onChange: (on) => save(on), onError: (error) => report(error) });
const order = choiceNodes({ label: "Order", options: [{ value: "new", label: "Newest first" }, { value: "old", label: "Oldest first" }] });
document.body.append(h("main", null, row, order));

const catalog = [...KIT_COMPONENTS, ...myRecords];
```

- `toggle` shows the asked state at once. While a promise of `onChange` runs, the row takes no press. When the promise fails, the switch goes back.
- `choiceNodes` shows its options as buttons in the flow of the page. A list with more than six options folds to its value. The box has `value`, `disabled` and the events of a `select`.
- `suggestNodes` gives the words that a text field suggests.
- `dragFrom` and `startDrag` give the points of a drag with a mouse, a pen or a finger. The page tells what a drop means.
- The option `scroll` of a drag scrolls a list while the pointer is near its upper or its lower end. `cover` tells the edge of a box over the end of the list. Below the list, a drag does not scroll it.
- A lost pointer, Escape and a second finger stop a drag. Then `end` runs, and `drop` does not.
- `h`, `s` and `el` make elements of HTML and SVG from attributes and children.
- `runInView` calls a step at an interval while a part is on the screen and the tab is in view. It does not start for a person who asks for less motion, and `prefersCalm` tells that.
- `renderRecorder` records each render of a component that draws again on its own: at new data, at a new time or at a new theme.

**The records:** `KIT_COMPONENTS` has a component record for the toggle and for the choice. Their mounts `toggleMount` and `choiceMount` follow the mount contract, so `defineMount` and `mountComponent` can draw them. The host serves the files of `dist/` below `/shared/splay/`, or it changes `module.href`.

**The telemetry:** each act of a person on a mounted control gives one point of the counter `splay.kit.acts` and one span. They have the attributes `splay.component.name` and `splay.kit.act` (`press`, `open` or `choose`). They do not have a word of the props.

`renderRecorder(id, telemetry)` gives each render one span `splay.component.render`, one point of the counter `splay.component.renders` and one point of the histogram `splay.component.render.duration`. The option `prefix` changes the start of these names, and `renderNames` gives them.

**One control only:** The entry `/kit-drag` has the drag, and `/kit-clock` has `runInView` and `prefersCalm`. A page with no bundler loads one file for each. The entry `/kit-render` has `renderRecorder` in two small files.

**The DOM helpers:** The entry `@mark1russell7/splay/dom` has the small helpers of a page in one file that imports nothing. It is the one home of these helpers, so a package with a viewer keeps no copy.

```ts
import { h, isDarkPage, watchTheme } from "@mark1russell7/splay/dom";

const title = h("h2", { class: "title" }, "Text with <b>markup</b> stays text");
const stop = watchTheme(document, () => draw(isDarkPage() ? "dark" : "light"));
```

- `h` makes an element of HTML and `s` makes an element of SVG. `el` selects one of the two from the tag.
- `setAttrs`, `attrText` and `append` have the rules of the builders for an element that a page has. A text child is never read as HTML. Only the attribute `html` is, so give it only HTML that you trust.
- `treeNode` makes the elements of a tree that is data. The parts of a picture are SVG, and the children of a `foreignObject` are HTML.
- `watchTheme` calls a function when the theme of the system or the attribute `data-theme` of the root changes. `isDarkPage` tells the theme of a page, also of the document of a frame.
- `mounted` marks the root of a component with the id of its record.

**The links of a part:** The entry `@mark1russell7/splay/links` has `safeHref` and `dataHref`. The props of `frame.document` have a stricter rule, because a fragment has its own prop there. A part gives them an address from a document, and draws a link only when an address comes back. An address with `javascript:` or `data:`, an address that starts with `//` and an address with a control character give `undefined`.

The entry has no dependency. Its types need the DOM types of TypeScript. Only this entry, its two small entries and the entry `/frame` need them.

### 12. The Sounds

The entry `@mark1russell7/splay/sounds` plays a short sound for an event of a page: a piece splits, a view zooms, an answer comes in. It uses Web Audio. A set of sounds is data, so there is no sound file.

```ts
import { createSounds, motionSounds, startOnPress } from "@mark1russell7/splay/sounds";

const sounds = createSounds({ volume: 0.6, telemetry, logger });
button.onclick = async () => {
  sounds.turn(!sounds.on);
  await sounds.start(); // A browser starts audio only in the handler of a press.
};
const stop = startOnPress(document, sounds); // For a choice that the page kept from the last visit.

sounds.play("send");
sounds.play("split", { pitch: 1.2, pan: -0.4 });

const motion = motionSounds();
const draw = (frame) => sounds.playAll(motion.next({ pieces: frame.boxes, width, height, out: frame.zoomsOut }));
```

- **The events:** `SOUND_EVENTS` has them: `touch`, `let-go`, `split`, `join`, `shape`, `shift`, `open`, `connect`, `zoom-in`, `zoom-out`, `send`, `reply`, `run-finished` and `run-failed`.
- **Off by default:** A player that is off makes no audio context, plays nothing and records nothing. `turn(false)` is silent at once.
- **The iPhone:** Where the browser has `navigator.audioSession`, the player sets its type to `playback`. Then the silent switch does not mute the page.
- **The bounds:** Sounds that fall together start 21 ms apart, so one second has at most 50 sounds. A sound that has to wait more than 160 ms is dropped. At most 32 voices play or wait at one time, and the option `voices` changes this bound.
- **The outcome:** `play` gives `played`, `off`, `locked` (no press yet), `late` or `voices`.

**The sets:** `CLICKY` is the first set. A set has an id, a name, a license, and one sound for each event. A sound has a level and its steps: a burst of noise in a band, or a tone that glides. The optional steps `reverse` are the sound of a view that goes out. `soundSetProblems` names the path of each problem, and `useSet` refuses a set with a problem.

**A picture that moves:** `motionSounds` compares the boxes of two frames. Each piece snaps one time for each 60 pixels of its way, so a small move gives one or two snaps and a large move gives many. Pieces that appear in one parent give one `split`, and pieces that go give one `join`. One frame gives at most eight sounds, and a picture with many pieces needs a longer way for each snap.

**The telemetry:** the counter `splay.sounds.played` has the attribute `splay.sound.event`. The counter `splay.sounds.dropped` also has `splay.sound.reason`. The start of the audio gives the span `splay.sounds.start`.

The entry has no dependency, and its types do not need the DOM types.

### 13. The Frames

The entry `@mark1russell7/splay/frame` shows HTML in a sandboxed frame. The sandbox has no `allow-same-origin`, so the scripts of the frame cannot read the page, its storage or its cookies.

```ts
import { sandboxFrame, withProbe, FRAME_COMPONENTS } from "@mark1russell7/splay/frame";

const { frame, setData, close } = sandboxFrame(html, {
  title: "The answer as a picture",
  data: rows,
  styles: ["/shared/tokens.css"],
  answer: (name, payload) => (name === "row" ? rowOf(payload) : undefined),
  telemetry,
  logger,
});
document.body.append(frame);
setData(newRows);
```

**A piece of HTML:** `sandboxFrame` makes a whole page from the piece. The height of the frame follows its content, and the frame follows the theme of the page. A script in the piece uses the API `window.page`:

- `page.data()` gives a promise of the data, and `page.onData(fn)` calls `fn` at each change of the data.
- `page.ask(name, payload)` sends a request, and `answer` of the page answers it. With no `answer`, each request fails.
- The option `api` changes the name `page`. The option `modules` loads modules into `window` before the first data.
- The option `full` makes the frame as high as its whole page. A page that grows with its own frame stops at the height that it had before.

**A finished page:** the component `frame.document` shows a page of the host with its title and its facts. `FRAME_COMPONENTS` has its record, and `documentMount` is its mount. The server adds the probe to that page with `withProbe(page)`, and the probe tells the height and the fragment. An address with a script scheme does not pass.

**The rules:** the option `rules` has the rights of the frame and the content that it can load. The two are data, so a settings file can hold them.

```ts
import { CLOSED_FRAME_RULES, frameRuleProblems, sandboxFrame, type FrameRules } from "@mark1russell7/splay/frame";

sandboxFrame(html, { title: "A picture", rules: CLOSED_FRAME_RULES }); // It loads nothing from the network.
const rules: FrameRules = { rights: ["allow-scripts"], content: { "default-src": ["'none'"], "script-src": ["'unsafe-inline'"], "style-src": ["'unsafe-inline'"], "img-src": ["https://images.example.com"] } };
frameRuleProblems(rules); // [], or the pointer and the words of each bad rule
```

- `rights` is a list from `FRAME_RIGHTS`. The list has no right to the origin of the page or to its window, so no rule can open the page to a frame.
- `content` becomes a Content Security Policy in the head of the frame. With no `content`, the frame has only the policy of its page.
- The rules are for HTML that the page has. The component `frame.document` loads an address, and the server of that address sends its policy.
- A bad rule makes no frame. `sandboxFrame` and `frameDocument` throw a `RangeError` with the pointer of the rule.
- A frame can always go to a different address, and that address can carry data. So do not give a secret to HTML that the page does not trust.

**The requests:** a request of a frame is not trusted. `answer` gets a name and a payload that the HTML chose, so check the two. The words of an error of `answer` go into the frame.

**The telemetry:** the histogram `splay.frame.start.duration` has the time to the first message. The histogram `splay.frame.ask.duration` and the span `splay.frame ask` have each request, with `error.type` for a failure. The counter `splay.frame.faults` counts the faults. Its attribute `splay.frame.fault` is `script` for an error that no code of the frame caught, and `load` for a load that its policy refused. No signal has the name or the payload of a request.

The entry has no dependency. Its types need the DOM types of TypeScript. `frameDocument`, `screenUnits` and `withProbe` have no DOM, so a server uses them in Node.js.

## API Reference

### Types

```typescript
// Symbol for marking custom types on objects
export const TYPE_SYMBOL: unique symbol;

// Data types (built-in + custom)
export type DataType =
  | "null"
  | "undefined"
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "array"
  | "object"
  | "function"
  | string; // Custom types

// Dimensions
export interface Size {
  width: number;
  height: number;
}

export interface Position {
  x: number;
  y: number;
}

// Context passed to viewer factories
export interface RenderContext<T = unknown> {
  data: T;                    // The value to render
  size: Size;                 // Available space
  path: string;               // Path like "$.users[0].name"
  depth: number;              // Nesting level
  render: (data: unknown, size: Size, path: string) => unknown; // Recursive render
}

// Viewer factory function
export interface ViewerFactory<Output = unknown> {
  (ctx: RenderContext): Output;
}

// Serializable component output (for SSR/procedures)
export interface ComponentOutput {
  type: string;                          // Component type
  props: Record<string, unknown>;        // Component props
  children?: ComponentOutput[];          // Child components
  key?: string | number;                 // Optional key for lists
}

// Component factory that returns serializable output
export type ComponentFactory<T = unknown> = (ctx: RenderContext<T>) => ComponentOutput;

// Registry interface
export interface Registry<Output> {
  register(type: DataType, factory: ViewerFactory<Output>): void;
  get(type: DataType): ViewerFactory<Output> | undefined;
  has(type: DataType): boolean;
}

// Dispatch configuration
export interface DispatchConfig<Output> {
  registry: Registry<Output>;
  fallback?: (type: DataType, data: unknown) => Output;
}

// Context for async resolution
export interface ResolveContext {
  [key: string]: unknown;  // api, theme, etc.
}

// Static or async value
export type DynamicValue<T = unknown> =
  | T
  | ((ctx: ResolveContext) => T | Promise<T>);

// Layout item with position and size
export interface LayoutItem {
  pos: Position;
  size: Size;
  index: number;
}
```

### Functions

#### Type Inference

**`inferType(value: unknown): DataType`**

Returns the DataType of a value using inference rules.

```typescript
import { inferType } from "@mark1russell7/splay";

inferType("hello");  // "string"
inferType([1, 2]);   // "array"
inferType({ [TYPE_SYMBOL]: "user", name: "Alice" }); // "user"
```

#### Registry

**`createRegistry<Output>(): Registry<Output>`**

Creates a new type registry for viewer factories.

```typescript
import { createRegistry } from "@mark1russell7/splay";

const registry = createRegistry<string>();
registry.register("string", (ctx) => `"${ctx.data}"`);
```

**Registry Methods:**
- `register(type: DataType, factory: ViewerFactory<Output>): void` - Register viewer
- `get(type: DataType): ViewerFactory<Output> | undefined` - Get viewer factory
- `has(type: DataType): boolean` - Check if type is registered

#### Dispatch

**`dispatch<Output>(data: unknown, size: Size, path: string, config: DispatchConfig<Output>): Output | undefined`**

Recursive dispatch algorithm - the core rendering function.

```typescript
import { dispatch } from "@mark1russell7/splay";

const result = dispatch(myData, { width: 400, height: 300 }, "$", {
  registry,
  fallback: (type, data) => `Unknown type: ${type}`
});
```

#### Resolution

**`resolve<T>(value: DynamicValue<T>, context?: ResolveContext): Promise<T>`**

Resolves static or async/dynamic values.

```typescript
import { resolve } from "@mark1russell7/splay";

const user = await resolve(userValue, { api: myApi, userId: "123" });
```

**`isDynamic(value: unknown): value is (ctx: ResolveContext) => unknown`**

Checks if a value is dynamic (function) and needs resolution.

```typescript
import { isDynamic } from "@mark1russell7/splay";

if (isDynamic(value)) {
  const resolved = await resolve(value, context);
}
```

#### Layout

**`gridLayout(container: Size, count: number, cols: number, rowHeight: number): LayoutItem[]`**

Computes grid positions for N items in a container.

```typescript
import { gridLayout } from "@mark1russell7/splay";

const items = gridLayout({ width: 400, height: 300 }, 10, 2, 40);
```

**`listLayout(container: Size, count: number, itemHeight: number): LayoutItem[]`**

Computes vertical list positions.

```typescript
import { listLayout } from "@mark1russell7/splay";

const rows = listLayout({ width: 400, height: 300 }, 5, 30);
```

**`splitLayout(container: Size, ratio?: number): { left: Size; right: Size }`**

Splits container horizontally at ratio (default 0.3).

```typescript
import { splitLayout } from "@mark1russell7/splay";

const { left, right } = splitLayout({ width: 400, height: 300 }, 0.4);
// left: { width: 160, height: 300 }
// right: { width: 240, height: 300 }
```

#### Paths

**`arrayPath(parent: string, index: number): string`**

Builds array element path.

```typescript
import { arrayPath } from "@mark1russell7/splay";

arrayPath("$.users", 0); // "$.users[0]"
```

**`objectPath(parent: string, key: string): string`**

Builds object property path.

```typescript
import { objectPath } from "@mark1russell7/splay";

objectPath("$.user", "name"); // "$.user.name"
```

**`pathDepth(path: string): number`**

Returns nesting depth (number of dots).

```typescript
import { pathDepth } from "@mark1russell7/splay";

pathDepth("$.users[0].name"); // 3
```

## Framework Adapters

Splay core is framework-agnostic. Use adapters for your framework:

### Official Adapters

- **React**: [@mark1russell7/splay-react](https://github.com/mark1russell7/splay-react) - React bindings with `<Viewer>` component

### Building an Adapter

An adapter wraps `dispatch()` in your framework's component system:

```typescript
// Minimal React adapter example
import { memo, type ReactNode } from "react";
import { dispatch, type Size, type Registry } from "@mark1russell7/splay";

export type ReactRegistry = Registry<ReactNode>;

export const Viewer = memo(function Viewer({
  data,
  size,
  path = "$",
  registry,
}: {
  data: unknown;
  size: Size;
  path?: string;
  registry: ReactRegistry;
}): ReactNode {
  return dispatch(data, size, path, {
    registry,
    fallback: (type) => <div style={{ color: "red" }}>Unknown: {type}</div>,
  }) ?? null;
});
```

**Adapter Requirements:**
1. Wrap `dispatch()` in framework component
2. Create registry typed for framework's output (e.g., `ReactNode`, `VNode`)
3. Provide primitive viewers for built-in types
4. Handle recursive rendering via `ctx.render()`

## Design Philosophy

1. **Minimal Core** - Only the essential algorithm (~180 lines)
2. **Framework-Agnostic** - No React/Vue/etc dependencies in core
3. **Type-Driven** - Dispatch based on inferred or tagged types
4. **Recursive** - Viewers call `ctx.render()` for nested data
5. **Composable** - Build complex UIs from simple viewers
6. **Pure Functions** - Layout utilities are pure, no side effects
7. **Zero Magic** - Explicit type registration, clear dispatch flow

## Dependencies

### Production

The root entry has **zero runtime dependencies**. The entries `@mark1russell7/splay/shapes`, `@mark1russell7/splay/bind` and `@mark1russell7/splay/bind-live` use `@mark1russell7/optional` for its `Result`, its readers and its check of a JSON Schema. The entry `@mark1russell7/splay/catalog` uses the same package. The entry `@mark1russell7/splay/live` uses it too, and `@mark1russell7/rigor-generators` for the canonical JSON of an input. The entry `@mark1russell7/splay/bind-query` also uses `@mark1russell7/coeval`, an optional peer dependency. The entries `@mark1russell7/splay/element` and `@mark1russell7/splay/react` have no dependency: the host gives its window and its React. The entries `@mark1russell7/splay/dom`, `@mark1russell7/splay/kit`, `@mark1russell7/splay/frame` and `@mark1russell7/splay/sounds` have no dependency.

### Development

- `typescript` (^7.0.0) - TypeScript compiler
- `vitest` (^5.0.0) - Testing framework
- `@mark1russell7/cue` - Build configuration tool

### Peer Dependencies

- `@mark1russell7/coeval` (optional) - The query evaluator of the entry `/bind-query`. The other entries do not need it

## Package Structure

```
splay/
├── src/
│   ├── index.ts          # Public API exports
│   ├── types.ts          # Core type definitions
│   ├── infer.ts          # Type inference (inferType)
│   ├── registry.ts       # Type registry (createRegistry)
│   ├── dispatch.ts       # Dispatch algorithm
│   ├── resolve.ts        # Async resolution (resolve, isDynamic)
│   ├── layout.ts         # Layout utilities (grid, list, split)
│   ├── path.ts           # Path utilities (arrayPath, objectPath, pathDepth)
│   ├── shapes.ts         # The entry /shapes (SHAPES, checkShape, viewersOf)
│   ├── document-shapes.ts # The shapes board, room, geo-map and page, part of /shapes
│   ├── shape-tables.ts   # The text tables of a shape (shapeTables), part of /shapes
│   ├── bind.ts           # The entry /bind (checkBinding, bindRows, proposeBindings, bindLive)
│   ├── bind-query.ts     # The entry /bind-query (queryStep, checkQueryStep)
│   ├── bind-live.ts      # The entry /bind-live (liveBinding, liveAdapter, pageApiOpen)
│   ├── live.ts           # The entry /live (mountLive, liveSources, checkLivePart)
│   ├── live-*.ts         # The modules of /live: the config, and the states with the shared subscriptions
│   ├── catalog.ts        # The entry /catalog (checkCatalog, list, describe, rank, validate, wordsOf)
│   ├── controls.ts       # The control records (checkControls, costOfControls), part of /catalog
│   ├── records.ts        # The entry /records: short entries of records and the fields of a JSON Schema
│   ├── chart-viewers.ts  # The entry /chart-viewers: the records of five chart viewers
│   ├── links.ts          # The entry /links (safeHref, dataHref)
│   ├── catalog-check.ts  # The checks that the two kinds of record share, part of /catalog
│   ├── mount.ts          # The types of the mount contract, part of /catalog
│   ├── mount-host.ts     # The host of one component, shared by /element and /react
│   ├── element.ts        # The entry /element (defineMount)
│   ├── react.ts          # The entry /react (mountComponent)
│   ├── dom.ts            # The entry /dom: the element builders, the theme of a page and the mark of a component
│   ├── kit.ts            # The entry /kit: the toggle, the choice, the drag and the builders of /dom
│   ├── kit-*.ts          # The modules of /kit, and the entries /kit-clock, /kit-drag and /kit-render. Only they, dom.ts and the modules of /frame use the DOM types
│   ├── frame.ts          # The entry /frame: the sandboxed frame and the framed document
│   ├── frame-*.ts        # The modules of /frame
│   ├── sounds.ts         # The entry /sounds: the sets, the player and the sounds of a picture that moves
│   ├── sound-*.ts        # The modules of /sounds
│   └── __tests__/        # Unit tests
├── dist/                 # Compiled output
├── package.json
├── tsconfig.json
├── tsconfig.core.json    # The check that no other module uses the DOM types
└── vitest.config.ts
```

## Integration with Ecosystem

Splay is the foundation for recursive data rendering in the mark1russell7 ecosystem:

```mermaid
graph TD
    A[splay core] --> B[splay-react]
    B --> C[Application UI]
    A --> D[client-splay procedures]
    D --> C

    style A fill:#4CAF50,color:#fff
    style B fill:#2196F3,color:#fff
    style C fill:#FF9800,color:#fff
    style D fill:#9C27B0,color:#fff
```

- **splay** - Framework-agnostic core (this package)
- **splay-react** - React adapter with `<Viewer>` component
- **client-splay** - Remote procedures for server-side rendering
- **Application** - A private application that uses splay for recursive data visualization

## Examples

### Example 1: String-Based Renderer

```typescript
import { createRegistry, dispatch, inferType } from "@mark1russell7/splay";

const registry = createRegistry<string>();

registry.register("string", (ctx) => `"${ctx.data}"`);
registry.register("number", (ctx) => String(ctx.data));
registry.register("array", (ctx) => {
  const arr = ctx.data as unknown[];
  const items = arr.map((item, i) =>
    ctx.render(item, ctx.size, `${ctx.path}[${i}]`)
  );
  return `[${items.join(", ")}]`;
});

const data = ["hello", 42, ["nested"]];
const result = dispatch(data, { width: 100, height: 100 }, "$", { registry });
console.log(result); // '["hello", 42, ["nested"]]'
```

### Example 2: Custom Types

```typescript
import { TYPE_SYMBOL, createRegistry, dispatch } from "@mark1russell7/splay";

const registry = createRegistry<string>();

// Register user viewer
registry.register("user", (ctx) => {
  const user = ctx.data as { name: string; role: string };
  return `${user.name} (${user.role})`;
});

// Tag object with custom type
const alice = {
  [TYPE_SYMBOL]: "user",
  name: "Alice",
  role: "Admin"
};

const result = dispatch(alice, { width: 100, height: 100 }, "$", { registry });
console.log(result); // "Alice (Admin)"
```

### Example 3: Async Data

```typescript
import { resolve, isDynamic, type DynamicValue } from "@mark1russell7/splay";

interface User {
  name: string;
  email: string;
}

const fetchUser = async (id: string): Promise<User> => {
  const response = await fetch(`/api/users/${id}`);
  return response.json();
};

const dynamicUser: DynamicValue<User> = async (ctx) => {
  return fetchUser(ctx.userId as string);
};

const user = await resolve(dynamicUser, { userId: "123" });
console.log(user); // { name: "...", email: "..." }
```

## License

MIT © Mark Russell

---

**Repository**: [github.com/mark1russell7/splay](https://github.com/mark1russell7/splay)
**Issues**: [github.com/mark1russell7/splay/issues](https://github.com/mark1russell7/splay/issues)
**Author**: Mark Russell ([github.com/mark1russell7](https://github.com/mark1russell7))
