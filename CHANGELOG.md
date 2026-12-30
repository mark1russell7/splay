# Change history

## 0.2.25

### Patch Changes

- 080fb37: The new entry `/dom` has the small DOM helpers of a page in one file that imports nothing. It has `h`, `s`, `el`, `setAttrs`, `attrText`, `append`, `treeNode`, `isDarkPage`, `watchTheme` and `mounted`. The entry `/kit` gives them too, so no import changes.
  
  `isDarkPage` takes a document as an option, for the theme of a frame. `treeNode` makes the elements of a tree that is data.

## 0.2.24

### Patch Changes

- 26ecd3d: The new entry `/live` binds a component to an operation of a source with a small config as data. `checkLivePart` and `LIVE_PART_SCHEMA` check the config. `liveSources` shares one subscription between the parts with the same input, over a subscribe function of the host. `mountLive` puts a component into an element, shows a stand-in while there is no value, and gives the component each change. The entry starts no request and no timer.

## 0.2.23

### Patch Changes

- 7252242: A host moves its component records, its frames and its drags to this package with less code.
  
  - The entry `/catalog` gets `recordsOf`, which makes records from short entries, `bareRecord` and `unknownFields`. The new entry `/records` has the same functions in one file that imports nothing.
  - The new entry `/chart-viewers` has the records of five chart viewers, and the host names the module of each one.
  - The new entry `/links` has `safeHref` and `dataHref`, which refuse a link address that runs a script.
  - The entry `/frame` takes the rules of a frame as data: the option `rules` of `sandboxFrame` and `frameDocument` has the rights and the content policy. `CLOSED_FRAME_RULES` loads nothing. A load that a policy refuses is a fault of the frame. The counter `splay.frame.faults` tells it from an error of a script.
  - The option `scroll` of a drag scrolls a list while the pointer is near its ends.
  - The new entries `/kit-clock`, `/kit-drag` and `/kit-render` give a page the clock, the drag or the render record with no other control.

## 0.2.22

### Patch Changes

- 4d737a6: The new entry `/frame` shows HTML that a page does not trust in a sandboxed frame. `sandboxFrame` gives the frame the data and the theme of the page, answers its requests, and sets its height. The component `frame.document` shows a finished page of the host. The entry `/kit` gets `runInView`, `prefersCalm` and `renderRecorder`, and the entry `/catalog` gets `schemaFields`.

## 0.2.21

### Patch Changes

- 949db97: The new entry `@mark1russell7/splay/sounds` plays a short sound for each event of a page, with Web Audio and no sound file. A set of sounds is data, and `CLICKY` is the first set. `createSounds` makes a player that is off by default, starts at a press of the reader, and holds a bound on its voices and on the sounds of one second. `motionSounds` gives the snaps, the splits and the joins of a picture that moves. The other entries do not change.

## 0.2.20

### Patch Changes

- b258544: The new entry `@mark1russell7/splay/bind-live` gives the source kind `live` for the bindings. A small config names a table, conditions, an order, a limit and a transport, and `liveBinding` makes a checked binding from it. `liveAdapter` follows the query through one function of the host. `pageApiOpen` makes that function from a page API with `collection(...).onSnapshot(...)`. The other entries do not change.
- b258544: The map of a part of a binding can read a nested value. The new optional field `paths` holds a JSON Pointer for each field of the shape that has no name in `fields`, for example `{ value: "/cost/usd" }`. A `SourceField` can have a `path`, and `proposeBindings` and `proposeCharts` put it into the map. `fields` keeps its meaning: a name is one key of the row.
- b258544: The new entry `@mark1russell7/splay/bind-query` gives a step runner for the bindings: `queryStep({ filters })` runs a query of `query/1` on the rows of a part. A condition reads a field of the page state with `{ $state: name }`, and a field with the value `null` removes its condition. `checkQueryStep` checks a program with no rows, and gives the columns of its result. The entry needs the optional peer dependency `@mark1russell7/coeval`. The other entries do not change.

## 0.2.19

### Patch Changes

- 03a8a6a: The new entry `/kit` has the controls of a page with no framework: `toggle`, `choiceNodes`, `suggestNodes`, `dragFrom` and the element builder `h`. `KIT_COMPONENTS` has a component record for the toggle and for the choice, and each record names a mount with telemetry.

## 0.2.18

### Patch Changes

- a1ed84e: The entry `/catalog` has a second kind of record: the control record. It is a class of a design kit, for example a button, with its composition rules, the facts that it shows, its state attributes and its cost. `checkControls` checks a list of records, and `costOfControls` adds the cost of a page.

## 0.2.17

### Patch Changes

- 945ea07: The shape `board` accepts an image: a shape of the kind `image` with a rectangle and a stored file, `{ "$file": <id> }`. The table view shows its text, or the name of its file. A patch, as the rule for 0.x gives for a new feature.

## 0.2.16

### Patch Changes

- a585d99: The entries `/shapes`, `/bind`, `/chart` and `/catalog` use the unsafe-key check of `@mark1russell7/optional/read` 1.8.0 in place of a local copy. Each check gives the same result and the same error.

## 0.2.15

### Patch Changes

- 4d0106c: The package comes from a build with newer versions of the build tools. Its API does not change.

## 0.2.14

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.2.13

### Patch Changes

- 72d958b: Two new entries put a component of the mount contract in a page. `defineMount(window, tag, mount)` of `@mark1russell7/splay/element` makes a custom element. `mountComponent(React, mount, { name })` of `@mark1russell7/splay/react` makes a React component from the React of the host. The two entries have no dependency.

## 0.2.12

### Patch Changes

- 06d269e: The entry `@mark1russell7/splay/shapes` has four new shapes for documents: `board`, `room`, `geo-map` and `page`. A shape can have the new field `schema`, a JSON Schema for all of its data, and `checkShape` checks it after the fields. A field can have the new kind `json` for a nested value, and the new role `content`. The new function `shapeTables(shape, data)` gives the data of each shape as text tables. `proposeBindings` gives no proposal for a shape with a schema.

## 0.2.11

### Patch Changes

- 02f85d1: The entry `@mark1russell7/splay/catalog` has the types `Mount`, `MountInput` and `Mounted`: the contract between a host and the module of a component. A mount takes an element and `{ props, rows, emit, theme, logger?, telemetry? }`, and it gives `{ update(rows, props), destroy() }`. A record has the new optional field `text`, the address of a pure function that gives the words of the component for a search. `checkRecord` checks it, and the new function `wordsOf(record, load, props, rows)` loads it and gives the words.

## 0.2.10

### Patch Changes

- 1063678: `proposeBindings` reads a source description: the fields of one list of rows, one list with a hint of its row count (`one` or `many`) and the key of its rows, or a schema with more lists. A list of many rows gets no shape of one row. Each part of a proposal takes a different list, so a schema with a list of nodes and a list of edges gives a graph. A proposal has the new field `partChoices`. `proposeCharts` takes the same source description.

## 0.2.9

### Patch Changes

- b3edf83: Add the entry `@mark1russell7/splay/chart`: a chart document in the format `chart/1`. A chart has a title, a binding of the entry `/bind`, formula columns, a viewer with its options and limit lines. `checkChart` checks a document and names the path of the first bad field. With a catalog, it also checks the viewer and its options. `proposeCharts` gives the charts that fit the fields of a source. `chartOfChoice` changes an older chart choice (kind, x, y and series) into a chart document, and `choiceOfChart` gives the choice back. The entry does no I/O. The root entry keeps zero dependencies.

## 0.2.8

### Patch Changes

- de7a00a: Add the entry `@mark1russell7/splay/catalog`: a catalog of view components that pages and replies pick from. A component record (version 1) is plain data. It has its shapes, the JSON Schema of its props, its events and its module under `/shared/`. It also has its order and its fit words with weights. `checkRecord` and `checkCatalog` give each problem with a JSON Pointer. `list`, `describe`, `rank` and `validate` read a catalog, and `resolveMajor` serves a block that names an older major. The dependency `@mark1russell7/optional` goes to `^1.7.0`, because only the entry `/catalog` imports its entry `/schema`. The root entry keeps zero dependencies.

## 0.2.7

### Patch Changes

- 7661f9f: Fix: a part or a field of a shape with the name `__proto__` changed the prototype of the records that `checkShape` and `bindRows` give. `checkShapeDefinition`, `checkShape` and `checkBinding` now refuse the names `__proto__`, `constructor` and `prototype` for a part and for a field, with the path of the name. `checkBinding` refuses them also as a field name in the map of a part, and `proposeBindings` does not propose a shape that has one. The checks build each record with `Object.fromEntries`, and read only the own fields of a row: an optional field or part with a name of the prototype of a record, for example `valueOf` or `hasOwnProperty`, no longer fails or throws when the data does not have it. The name of a source field, of the key `from` and of an argument stays free, because it is data of the source.

## 0.2.6

### Patch Changes

- 9639766: Add the entry `@mark1russell7/splay/bind`: a binding maps a source of rows to a shape as data. `checkBinding` checks a binding document, `bindRows` maps and checks the rows and names the source field of a mismatch, `proposeBindings` gives the bindings that the fields of a source can fill, and `bindOnce` and `bindLive` read a source through an adapter of the host. The entry `/shapes` gets the shapes `sequence`, `figures`, `options` and `text`, and a part can limit the count of its rows with `minRows` and `maxRows`. The root entry keeps zero dependencies.

## 0.2.5

### Patch Changes

- af1b3f4: Add the entry `@mark1russell7/splay/shapes`: ten data shapes as parts and typed fields with roles, `checkShape` with the path of each error, `checkShapeDefinition`, `shapeType` and `shaped` for registry dispatch, and `viewersOf` for the viewers that accept a shape. The root entry keeps zero dependencies.

## 0.2.4

### Patch Changes

- 79b06be: An automated dependency update changes the shipped files, so this PATCH ships them.
- e122491: An automated dependency update changes the shipped files, so this PATCH ships them.

## 0.2.3

### Changes

- The export `.` has a `default` condition next to `import`, so a tool that does not know the condition `import` finds the same file. The code does not change.

## 0.2.2

### Changes

- The README describes an application that uses the package in general words. The code does not change.

## 0.2.1

### Changes

- The package no longer ships `dist/.tsbuildinfo`, the build cache of TypeScript. No user reads it, and it changed on each build.
- The README links to the project site, where you edit JSON and see `dispatch` render it.

## 0.2.0

### Changes

- `objectPath` puts a key with `.`, `[` or `]` in quoted brackets: `objectPath("$", "a.b")` gives `$['a.b']`. Before, it gave `$.a.b`, the same path as the nested key `{ a: { b } }`. A backslash escapes `'` and `\` in a quoted key. Other keys keep the dot form.
- `pathDepth` counts a quoted key as one level, as a key after a dot. A dot in a quoted key does not count. Before, `pathDepth("$.a.b")` gave 3 for the key `a.b`.

The path of a key with `.`, `[` or `]` changes. Thus this version is a breaking change (before 1.0.0, MINOR).

## 0.1.0

The first version on npm. Before, projects installed the package from GitHub (`github:mark1russell7/splay`).

`@mark1russell7/splay` renders any data recursively. You register a viewer for each type (`string`, `array`, `object`, or your own type such as `user`). `dispatch` infers the type of a value, calls its viewer, and gives the viewer a `render` function for the nested values. The output type is yours: React elements, Vue nodes, strings. The core has no dependencies.

### Functions

- `dispatch`, `createRegistry` and `inferType`, with `TYPE_SYMBOL` for custom types.
- Async values: `resolve` and `isDynamic`.
- Layout math: `gridLayout`, `listLayout` and `splitLayout`.
- Path helpers: `arrayPath`, `objectPath` and `pathDepth`.
- Tests of each module (42 tests).

### Changes for the release

- Node.js 22 or later (was 25).
- The package lists its license, change history and README, and leaves the tests out of the tarball.
