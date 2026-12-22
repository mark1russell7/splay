/**
 * The mount contract as a custom element. `defineMount` gives a tag to a component, and then each page and each
 * framework can use the tag. The entry has no dependency, and it does not need the DOM types: the host gives its window.
 */

import { hostMount, type HostElement, type MountHost, type MountPhase, type MountTheme } from "./mount-host.js";
import type { Mount, MountLogger, MountTelemetry } from "./mount.js";

export type { MountPhase, MountTheme } from "./mount-host.js";

/** The name of the event that the element gives when a component fails or an attribute is not JSON. */
export const MOUNT_ERROR_EVENT = "mount-error";

/** The detail of the event `mount-error`. */
export interface MountErrorDetail {
  /** The step of the component that failed, or `attribute` for an attribute that is not JSON. */
  readonly phase: MountPhase | "attribute";
  /** The value that the step threw. */
  readonly error: unknown;
}

/** The part of an HTML element that the custom element uses. */
export interface PageElement extends HostElement {
  /** This property tells if the element is in the page. */
  readonly isConnected: boolean;
  /** This function gives the value of an attribute. */
  getAttribute(name: string): string | null;
}

/** The part of a window that `defineMount` uses. The global `window` of a browser fits this type. */
export interface MountPage<El extends PageElement, PageEvent> {
  /** The base class of each HTML element. */
  readonly HTMLElement: new () => El & { dispatchEvent(event: PageEvent): boolean };
  /** The class of an event with a detail. */
  readonly CustomEvent: new (type: string, init?: { readonly detail?: unknown }) => PageEvent;
  /** The list of the custom elements of the page. */
  readonly customElements: { define(tag: string, element: new () => El): void };
}

/** The options of a custom element. */
export interface MountElementOptions {
  /** This function gives the theme of an element that has no attribute `theme`. The default is `light`. */
  readonly theme?: () => MountTheme;
  /** The logger of the warnings. */
  readonly logger?: MountLogger;
  /** The tracer and the meter of the page. */
  readonly telemetry?: MountTelemetry;
}

/** The properties of a mounted element. */
export interface MountElement<Props = unknown, Rows = unknown> {
  /** The props of the component. The attribute `props` sets this property from JSON. */
  props: Props | null | undefined;
  /** The rows of the component. The attribute `rows` sets this property from JSON. */
  rows: Rows | null | undefined;
}

/**
 * This function makes a custom element from a component of the mount contract, and gives it the tag.
 *
 * - The component draws into the element itself, so the styles of the page apply to it.
 * - The properties `props` and `rows` take values. The attributes `props` and `rows` take JSON. The last write wins.
 * - Many writes in one task give one `update`.
 * - The attribute `theme` is `light` or `dark`. A new theme starts the component again.
 * - Each event of the component is an event of the element with the same name. Its `detail` is the payload.
 * - A component that fails leaves the element empty, and the element gives the event `mount-error`.
 * - A move of the element in the page keeps the component and its state.
 *
 * A page can show two versions of a component side by side: give each version its own tag. A tag has one component for
 * the life of the page, so the browser throws when the tag exists.
 */
export function defineMount<Props, Rows, El extends PageElement, PageEvent>(
  page: MountPage<El, PageEvent>,
  tag: string,
  mount: Mount<Props, Rows, El>,
  options: MountElementOptions = {},
): void {
  const { theme: pageTheme, logger, telemetry } = options;
  const Base = page.HTMLElement as new () => PageElement & { dispatchEvent(event: PageEvent): boolean };

  class MountedElement extends Base implements MountElement<Props, Rows> {
    static readonly observedAttributes: readonly string[] = ["props", "rows", "theme"];

    #props: Props | null | undefined;
    #rows: Rows | null | undefined;
    #host: MountHost<Props, Rows> | undefined;
    #due = false;

    get props(): Props | null | undefined {
      return this.#props;
    }
    set props(value: Props | null | undefined) {
      this.#props = value;
      this.#later();
    }

    get rows(): Rows | null | undefined {
      return this.#rows;
    }
    set rows(value: Rows | null | undefined) {
      this.#rows = value;
      this.#later();
    }

    connectedCallback(): void {
      // A page can set a property before the browser knows the tag. Such a property hides the setter of the class.
      for (const name of ["props", "rows"] as const) {
        const own = Object.getOwnPropertyDescriptor(this, name);
        if (own === undefined) continue;
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, own.value);
      }
      // The contract draws at once. After a move, the component is in the element already.
      if (this.#host === undefined) this.#show();
    }

    disconnectedCallback(): void {
      this.#later();
    }

    attributeChangedCallback(name: string, _before: string | null, value: string | null): void {
      if (name === "theme") {
        this.#later();
        return;
      }
      let read: unknown;
      try {
        read = value === null ? undefined : JSON.parse(value);
      } catch (error) {
        logger?.warn(`The attribute ${name} of the element ${tag} is not JSON.`, { attribute: name, tag });
        this.#give(MOUNT_ERROR_EVENT, { phase: "attribute", error } satisfies MountErrorDetail);
        return;
      }
      if (name === "props") this.props = read as Props | undefined;
      else this.rows = read as Rows | undefined;
    }

    #give(type: string, detail: unknown): void {
      this.dispatchEvent(new page.CustomEvent(type, { detail }));
    }

    /** This function shows the last facts after the code that runs now. An element that is out of the page then ends its component. */
    #later(): void {
      if (this.#due || this.#host === undefined) return;
      this.#due = true;
      void Promise.resolve().then(() => {
        this.#due = false;
        if (this.isConnected) this.#show();
        else this.#close();
      });
    }

    #show(): void {
      this.#host ??= hostMount<Props, Rows, El>(this as unknown as El, mount, { name: tag, emit: (event, payload) => this.#give(event, payload), logger, telemetry });
      const word = this.getAttribute("theme");
      const theme = word === "light" || word === "dark" ? word : (pageTheme?.() ?? "light");
      for (const failure of this.#host.show({ props: this.#props, rows: this.#rows, theme })) this.#give(MOUNT_ERROR_EVENT, failure satisfies MountErrorDetail);
    }

    #close(): void {
      const host = this.#host;
      this.#host = undefined;
      for (const failure of host?.close() ?? []) this.#give(MOUNT_ERROR_EVENT, failure satisfies MountErrorDetail);
    }
  }

  page.customElements.define(tag, MountedElement as unknown as new () => El);
}
