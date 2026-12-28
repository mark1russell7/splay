/**
 * The component record of a framed document. It is plain data, so a page document or a procedure over a catalog can pick it.
 * The host serves the files of `dist/` of this package below `/shared/splay/`. A host with a different address changes `module.href`.
 */

import type { ComponentRecord, JsonSchema } from "./catalog.js";
import { DOCUMENT_ADDRESS, DOCUMENT_HEIGHT_MAX, DOCUMENT_ID } from "./frame-mount.js";

const HREF = "/shared/splay/frame.js";
const text = (says: string, more: Readonly<Record<string, unknown>> = {}): JsonSchema => ({ type: "string", description: says, ...more });
const some = { pattern: "\\S" };
const pixels = (says: string): JsonSchema => ({ type: "integer", minimum: 60, maximum: DOCUMENT_HEIGHT_MAX, description: says });
const object = (properties: Readonly<Record<string, JsonSchema>>, required: readonly string[], more: Readonly<Record<string, unknown>> = {}): JsonSchema => ({ type: "object", properties, required, additionalProperties: false, ...more });

const DOCUMENT: ComponentRecord = {
  id: DOCUMENT_ID,
  version: "1.0.0",
  kind: "frame",
  places: ["page"],
  title: "Framed document",
  hint: "A finished page in a sandboxed frame, with its title and its facts.",
  icon: ["M4 4h16v16H4z", "M4 9h16", "M8 13h8", "M8 16h5"],
  layer: "document",
  order: 40,
  accepts: [],
  props: object(
    {
      title: text("The title of the document.", some),
      src: text("The address of the page: a path of the site or an https address. Without it, the block shows only its words.", { pattern: DOCUMENT_ADDRESS }),
      hash: text("The fragment to open the page at, with no #.", { maxLength: 200, pattern: "^[^\\s#]*$" }),
      facts: {
        type: "array",
        description: "The facts of the document, for example its day and its owner.",
        items: object({ name: text("The name of the fact.", some), value: text("The value of the fact.", some) }, ["name", "value"]),
      },
      about: text("What the document is about."),
      note: text("A line below the frame."),
      link: object({ href: text("The address of the link.", { pattern: DOCUMENT_ADDRESS }), label: text("The words of the link.", some) }, ["href", "label"], { description: "A link below the frame." }),
      minHeight: pixels("The least height of the frame in pixels. The default is 240."),
      maxHeight: pixels("The most height of the frame in pixels. The default is 20000."),
    },
    ["title"],
  ),
  actions: [
    { event: "height", payload: object({ height: { type: "number", minimum: 0 } }, ["height"]), says: "The height of the frame changed, in pixels." },
    { event: "hash", payload: object({ hash: { type: "string" } }, ["hash"]), says: "The fragment of the page in the frame changed. The text has no #." },
  ],
  module: { href: HREF, export: "documentMount" },
  text: { href: HREF, export: "documentWords" },
  fits: [
    { words: ["document", "report", "study", "review", "analysis"], weight: 3 },
    { words: ["frame", "page", "html"], weight: 1 },
  ],
  preview: { props: { title: "Third quarter", facts: [{ name: "Day", value: "2026-10-01" }], about: "The results of the quarter", src: "/reports/third-quarter/" } },
  tests: {
    fit: [
      { props: { title: "Third quarter" } },
      {
        props: {
          title: "Third quarter",
          src: "https://example.com/report",
          hash: "results",
          facts: [{ name: "Owner", value: "Finance" }],
          note: "The numbers are final.",
          link: { href: "/reports/", label: "Each report" },
          minHeight: 300,
          maxHeight: 3000,
        },
      },
    ],
    misfit: [
      { props: { src: "/reports/" }, field: "/props/title" },
      { props: { title: "A script", src: "javascript:alert(1)" }, field: "/props/src" },
      { props: { title: "A different host", src: "//example.com/" }, field: "/props/src" },
      { props: { title: "A bad link", link: { href: "data:text/html,x", label: "Open" } }, field: "/props/link/href" },
    ],
  },
};

/** The component records of the entry `/frame`. A host adds them to its catalog. */
export const FRAME_COMPONENTS: readonly ComponentRecord[] = [DOCUMENT];
