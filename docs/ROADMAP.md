# Roadmap

This file is the plan of splay. The Status page of the site reads it.

| ID | Item | Status | Summary |
| --- | --- | --- | --- |
| C1 | The conventions check in CI | in progress | CI starts `pnpm check:conventions`, the rules of `@mark1russell7/conventions`. The package has no console call. A new call fails at once, and each call fails from 2027-01-20. |
| S1 | Data shapes | done | The entry `/shapes` names eighteen kinds of data as parts and typed fields with roles. The kinds `board`, `room`, `geo-map` and `page` are documents, and each one has a JSON Schema. `checkShape` names the path of each error, and `viewersOf` gives the viewers that accept a shape. `shapeTables` gives the data as text tables. The site has a live panel. |
| S2 | Bindings | done | The entry `/bind` maps a source of rows to a shape with a binding, which is data. `checkBinding` checks the document, and `bindRows` names the path and the source field of a mismatch. `proposeBindings` gives the bindings that the fields of a source can fill. `bindLive` follows a live source through an adapter of the host. The site has a live panel. |
| S5 | Source hints of the proposals | done | `proposeBindings` reads a hint of the row count (`one` or `many`) and sources with more than one list, so it proposes a graph from a list of nodes and a list of edges. The map of a part can name a nested value by its path, a JSON Pointer in `paths`, and a source field can have a `path`. |
| S3 | The catalog | done | The entry `/catalog` holds component records as data. A record has shapes, a props schema, events, a module and fit words. `checkCatalog` names each problem by JSON Pointer. `list`, `describe`, `rank`, `validate` and `resolveMajor` read the catalog. |
| S6 | The mount contract and the words of a component | done | The entry `/catalog` has the type `Mount` with its input and its result. The optional record field `text` names a pure function, and `wordsOf` gives the words of a component for a search. |
| S7 | A component in each page and in React | done | The entry `/element` makes a custom element from a component of the mount contract, and the entry `/react` makes a React component from the React of the host. The two share one host: a new theme starts the component again, and a failure leaves an empty element and an error. |
| S4 | Chart documents | done | The entry `/chart` holds a chart as data: a title, a binding, formula columns, a viewer with options and limit lines. `checkChart` names the path of the first bad field. `proposeCharts` gives the charts that fit a source. `chartOfChoice` changes an older chart choice with no loss. |
| C2 | The build output out of git | later | A dependent installs the package from git at a commit, so git keeps `dist/`. When the dependent uses the npm release, `dist/` leaves git, and the exceptions of the rules `no-build-output` and `typed-scripts` go. The entries `/shapes` and `/bind` have no built files in git: install them from npm. |
