/**
 * The mount contract as a React component. `mountComponent` turns a component into a function component. The host gives
 * its own React, so this entry has no dependency and no peer dependency, and it works with each version that has hooks.
 */

import { hostMount, type HostElement, type MountFailure, type MountHost, type MountTheme } from "./mount-host.js";
import type { Mount, MountLogger, MountTelemetry } from "./mount.js";

export type { MountFailure, MountPhase, MountTheme } from "./mount-host.js";

/** A reference of React. */
export interface ReactRef<T> {
  /** The value of the reference. */
  current: T;
}

/** The part of React that `mountComponent` uses. The module `react` fits this type. */
export interface ReactParts<Node> {
  /** This function makes an element. */
  createElement(type: "div", props: Record<string, unknown>): Node;
  /** This hook keeps a value. */
  useRef<T>(initial: T): ReactRef<T>;
  /** This hook runs an effect before the browser paints. */
  useLayoutEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}

/** The props of the React component. */
export interface MountViewProps<Props = unknown, Rows = unknown> {
  /** The props of the component. A new object gives one `update`, so keep the object when its values are the same. */
  readonly props?: Props | null | undefined;
  /** The rows of the component. A new object gives one `update`. */
  readonly rows?: Rows | null | undefined;
  /** The color scheme of the page. A new theme starts the component again. */
  readonly theme: MountTheme;
  /** This function gets each event of the component. */
  readonly onEvent?: ((event: string, payload?: unknown) => void) | undefined;
  /**
   * This function gets each step that failed. With no function, a failed mount or update goes to the nearest error
   * boundary. React removes a component during a destroy, so a failed destroy goes only to the logger.
   */
  readonly onFailure?: ((failure: MountFailure) => void) | undefined;
  /** The class of the element that holds the component. */
  readonly className?: string | undefined;
}

/** The options of a React component. */
export interface MountComponentOptions {
  /** The name of the component in the telemetry and in the tools of React. */
  readonly name: string;
  /** The logger of the warnings. */
  readonly logger?: MountLogger;
  /** The tracer and the meter of the page. */
  readonly telemetry?: MountTelemetry;
}

/** A function component of React. */
export interface MountView<Props, Rows, Node> {
  (props: MountViewProps<Props, Rows>): Node;
  /** The name of the component in the tools of React. */
  displayName: string;
}

/**
 * This function makes a React component from a component of the mount contract. The React component makes one `div`, and
 * the component draws into it. On a server, the `div` is empty, and the component starts in the browser.
 */
export function mountComponent<Props, Rows, El extends HostElement, Node>(
  react: ReactParts<Node>,
  mount: Mount<Props, Rows, El>,
  options: MountComponentOptions,
): MountView<Props, Rows, Node> {
  const { name, logger, telemetry } = options;

  const report = (failures: readonly MountFailure[], onFailure: MountViewProps["onFailure"]): void => {
    if (onFailure !== undefined) {
      for (const failure of failures) onFailure(failure);
      return;
    }
    const first = failures.find(({ phase }) => phase !== "destroy");
    if (first !== undefined) throw first.error;
  };

  const view = (input: MountViewProps<Props, Rows>): Node => {
    const element = react.useRef<El | null>(null);
    const host = react.useRef<MountHost<Props, Rows> | null>(null);
    // The functions of the last render. An event then never goes to a function of an old render.
    const last = react.useRef(input);

    react.useLayoutEffect(() => {
      const el = element.current;
      if (el === null) return undefined;
      const made = hostMount<Props, Rows, El>(el, mount, { name, emit: (event, payload) => last.current.onEvent?.(event, payload), logger, telemetry });
      host.current = made;
      return () => {
        host.current = null;
        report(made.close(), last.current.onFailure);
      };
    }, []);

    react.useLayoutEffect(() => {
      last.current = input;
      report(host.current?.show({ props: input.props, rows: input.rows, theme: input.theme }) ?? [], input.onFailure);
    });

    return react.createElement("div", { ref: element, className: input.className });
  };
  return Object.assign(view, { displayName: name });
}
