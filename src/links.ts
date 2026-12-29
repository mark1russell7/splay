/**
 * The link addresses that a part of a page can draw. A field of a document comes from a person or from a program, so an
 * address in it can be `javascript:` or `data:`. These functions give the address back, or `undefined`. A part then draws the
 * text with no link. The entry has no dependency and no DOM.
 */

/** A space, a control character or a backslash. A browser removes or changes these characters, so a check of the text before them is not safe. */
const CHANGED = /[\u0000- \u007f-\u009f\\]/;

/**
 * This function gives a link address that is safe to draw, or `undefined`.
 * It accepts a path of the site (one `/`, not `//`), a fragment that starts with `#`, and an address with `http:` or `https:`.
 */
export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string" || value === "" || CHANGED.test(value)) return undefined;
  if (value.startsWith("#")) return value;
  if (value.startsWith("/")) return value.startsWith("//") ? undefined : value;
  return /^https?:\/\/[^/]/i.test(value) ? value : undefined;
}

/** This function gives a link address of stored data, or `undefined`: a path of the site or an address with `https:`. Data has no fragment and no `http:`. */
export function dataHref(value: unknown): string | undefined {
  const href = safeHref(value);
  return href !== undefined && (href.startsWith("/") || /^https:/i.test(href)) ? href : undefined;
}
