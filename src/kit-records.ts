/**
 * The controls of the kit as component records of a catalog. The records are plain data. Thus a page, a JSON definition or a
 * procedure over a catalog can pick a control, check its props and draw it. This module uses no API of a browser.
 *
 * The host serves the files of `dist/` of this package below `/shared/splay/`. A host with a different address changes `module.href`.
 */

import type { ComponentRecord, JsonSchema } from "./catalog.js";

const HREF = "/shared/splay/kit.js";
const text = (says: string, minLength = 0): JsonSchema => ({ type: "string", description: says, ...(minLength > 0 ? { minLength } : {}) });
const flag = (says: string): JsonSchema => ({ type: "boolean", description: says });

const TOGGLE: ComponentRecord = {
  id: "kit.toggle",
  version: "1.0.0",
  kind: "frame",
  places: ["page", "reply"],
  title: "Toggle",
  hint: "One row with a label and a switch. The switch shows on or off.",
  icon: ["M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7z", "M17 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5z"],
  layer: "control",
  order: 10,
  accepts: [],
  props: {
    type: "object",
    properties: {
      label: text("The words of the row. They are the name of the switch too.", 1),
      on: flag("The state of the switch. The default is off."),
      disabled: flag("True turns the switch off for presses."),
      title: text("A tip on the switch."),
    },
    required: ["label"],
    additionalProperties: false,
  },
  actions: [
    {
      event: "change",
      payload: { type: "object", properties: { on: { type: "boolean" } }, required: ["on"], additionalProperties: false },
      says: "A person pressed the switch. The payload has the asked state.",
    },
  ],
  module: { href: HREF, export: "toggleMount" },
  fits: [{ words: ["toggle", "switch", "setting", "on", "off"], weight: 3 }],
  preview: { props: { label: "Notifications", on: true } },
  tests: {
    fit: [{ props: { label: "Sounds" } }, { props: { label: "Sounds", on: false, disabled: true, title: "This device has no sound." } }],
    misfit: [{ props: { label: "Sounds", on: "yes" }, field: "/props/on" }],
  },
};

const CHOICE: ComponentRecord = {
  id: "kit.choice-nodes",
  version: "1.0.0",
  kind: "frame",
  places: ["page", "reply"],
  title: "Choice",
  hint: "One value of a list, as buttons in the flow of the page. A long list folds to its value.",
  icon: ["M4 5h16v4H4z", "M4 11h16v4H4z", "M4 17h16v4H4z"],
  layer: "control",
  order: 20,
  accepts: [],
  props: {
    type: "object",
    properties: {
      label: text("The name of the choice for a screen reader.", 1),
      options: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            value: text("The value of the option."),
            label: text("The words of the option."),
            hint: text("A tip on the option."),
            group: text("The heading over the option."),
            off: flag("True shows the option, but nobody can choose it."),
          },
          required: ["value", "label"],
          additionalProperties: false,
        },
      },
      value: text("The chosen value. Without it, the first option is the value."),
      fold: flag("True folds the options, and false shows them."),
      disabled: flag("True takes no press."),
    },
    required: ["label", "options"],
    additionalProperties: false,
  },
  actions: [
    {
      event: "change",
      payload: { type: "object", properties: { value: { type: "string" } }, required: ["value"], additionalProperties: false },
      says: "A person chose a different value. The payload has the value.",
    },
  ],
  module: { href: HREF, export: "choiceMount" },
  fits: [{ words: ["choice", "choose", "pick", "select", "dropdown", "option"], weight: 3 }],
  preview: { props: { label: "Order", options: [{ value: "new", label: "Newest first" }, { value: "old", label: "Oldest first" }], value: "new" } },
  tests: {
    fit: [{ props: { label: "Size", options: [{ value: "s", label: "Small", group: "Usual", hint: "For a phone" }, { value: "l", label: "Large", off: true }], fold: true } }],
    misfit: [
      { props: { label: "Size", options: [] }, field: "/props/options" },
      { props: { label: "Size", options: [{ value: 1, label: "One" }] }, field: "/props/options/0/value" },
    ],
  },
};

/** The component records of the controls of the kit, in their order. A host adds them to its catalog. */
export const KIT_COMPONENTS: readonly ComponentRecord[] = [TOGGLE, CHOICE];
