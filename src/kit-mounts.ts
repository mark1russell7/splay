/**
 * The controls of the kit on the mount contract. A record of a catalog names each of these functions. Thus a host draws a
 * control from its props alone. A control reads no rows.
 *
 * Each act of a person gives one point of the counter `splay.kit.acts` and one span, through the telemetry of the host.
 * They have the id of the control and the act. They do not have a word of the props or a value that the person chose.
 */

import { choiceIn, type ChoiceAct, type ChoiceBox, type ChoiceOption } from "./kit-choice.js";
import { append, h } from "./kit-dom.js";
import { setToggle, toggle } from "./kit-toggle.js";
import type { Mount, MountInput } from "./mount.js";

/** The counter of the acts of a person on a control. */
export const KIT_ACTS = "splay.kit.acts";
/** The attribute with the act: `press`, `open` or `choose`. */
export const ATTR_KIT_ACT = "splay.kit.act";
/** The attribute with the id of the control. The entries `/element` and `/react` use the same key for a component. */
const ATTR_COMPONENT = "splay.component.name";

/** An act of a person on a control. */
export type KitAct = "press" | ChoiceAct;

/**
 * This function gives the function that records the acts on a control. A host with no telemetry records nothing, and a fault of
 * the telemetry gives a warning and stops no control.
 */
function recorder(id: string, { telemetry, logger }: MountInput): (act: KitAct) => void {
  const acts = telemetry?.meter?.createCounter(KIT_ACTS, { unit: "{act}", description: "The acts of a person on a control of the kit." });
  return (act) => {
    const attributes = { [ATTR_COMPONENT]: id, [ATTR_KIT_ACT]: act };
    try {
      telemetry?.tracer?.startSpan(`splay.kit ${act}`, { attributes }).end();
      acts?.add(1, attributes);
    } catch (error) {
      logger?.warn("The telemetry of a control failed.", { ...attributes, "error.type": error instanceof Error ? error.name : typeof error });
    }
  };
}

/** The props of the toggle. */
export interface ToggleProps {
  /** The words of the row. They are the name of the switch too. */
  readonly label: string;
  /** The state of the switch. The default is off. */
  readonly on?: boolean;
  /** True turns the switch off for presses. */
  readonly disabled?: boolean;
  /** A tip on the switch. */
  readonly title?: string;
}

/** The payload of the event `change` of the toggle. */
export interface ToggleChange {
  readonly on: boolean;
}

/** This function mounts a toggle. The event `change` has the asked state. New props set the true state. */
export const toggleMount: Mount<ToggleProps, unknown, HTMLElement> = (el, input) => {
  const record = recorder("kit.toggle", input);
  let shown = input.props ?? undefined;
  const draw = (props: ToggleProps | undefined): HTMLElement => {
    const row = toggle({
      label: props?.label ?? "",
      on: props?.on === true,
      disabled: props?.disabled,
      title: props?.title,
      onChange: (on) => {
        record("press");
        input.emit("change", { on } satisfies ToggleChange);
      },
    });
    el.replaceChildren(row);
    return row;
  };
  let row = draw(shown);
  return {
    update(_rows, props) {
      const next = props ?? undefined;
      // The same words keep the switch in the page, so it keeps the focus.
      if (next?.label === shown?.label && next?.title === shown?.title) setToggle(row, next?.on === true, next?.disabled === true);
      else row = draw(next);
      shown = next;
    },
    destroy: () => el.replaceChildren(),
  };
};

/** The props of the choice. */
export interface ChoiceProps {
  /** The name of the choice for a screen reader. */
  readonly label: string;
  /** The options, in their order. */
  readonly options: readonly ChoiceOption[];
  /** The chosen value. Without it, the first option is the value. */
  readonly value?: string;
  /** True folds the options, and false shows them. Without it, a long list folds. */
  readonly fold?: boolean;
  /** True takes no press. */
  readonly disabled?: boolean;
}

/** The payload of the event `change` of the choice. */
export interface ChoiceChange {
  readonly value: string;
}

/** This function mounts a choice. The event `change` has the chosen value. New props give new options and a new value, with no event. */
export const choiceMount: Mount<ChoiceProps, unknown, HTMLElement> = (el, input) => {
  const record = recorder("kit.choice-nodes", input);
  let shown = input.props ?? undefined;
  const draw = (props: ChoiceProps | undefined): ChoiceBox => {
    const box = choiceIn(h("span"), {
      label: props?.label ?? "",
      options: props?.options ?? [],
      value: props?.value,
      fold: props?.fold,
      onAct: record,
      onPick: (value) => input.emit("change", { value } satisfies ChoiceChange),
    });
    box.disabled = props?.disabled === true;
    el.replaceChildren();
    append(el, [box]);
    return box;
  };
  let box = draw(shown);
  return {
    update(_rows, props) {
      const next = props ?? undefined;
      if (next?.label === shown?.label && next?.fold === shown?.fold) {
        // An absent value is the default again: the first option, as at the mount.
        box.setOptions(next?.options ?? [], next?.value ?? "");
        box.disabled = next?.disabled === true;
      } else box = draw(next);
      shown = next;
    },
    destroy: () => el.replaceChildren(),
  };
};
