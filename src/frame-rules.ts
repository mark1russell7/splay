/**
 * The rules of a sandboxed frame, as data: the rights of its scripts and the addresses that its content can load.
 *
 * - `rights` becomes the attribute `sandbox` of the frame. There is no right for the origin of the page or for the window of the page.
 * - `content` becomes a Content Security Policy in the head of the frame. With no `content`, the frame has only the policy of its page.
 * - `frameRuleProblems` names each bad rule by JSON Pointer, so a rule can come from a settings file.
 *
 * The rules hold what the frame loads. A frame can always send its own window to a different address, and that address can carry
 * data. So do not give a secret to HTML that the page does not trust.
 *
 * This module has no DOM and no import, so a server makes the same policy for a header.
 */

/** The rights that a frame can have. The rights that reach the page (`allow-same-origin`, `allow-top-navigation` and its forms) are not in the list. */
export const FRAME_RIGHTS = ["allow-scripts", "allow-forms", "allow-popups", "allow-modals", "allow-downloads", "allow-pointer-lock"] as const;

/** A right of a frame. */
export type FrameRight = (typeof FRAME_RIGHTS)[number];

/** The directives that a rule can set. A policy in the head of a page ignores `frame-ancestors`, `sandbox` and the reports, so they are not in the list. */
export const FRAME_DIRECTIVES = ["default-src", "script-src", "style-src", "img-src", "font-src", "connect-src", "media-src", "frame-src", "worker-src", "object-src", "form-action", "base-uri"] as const;

/** A directive of the content of a frame. */
export type FrameDirective = (typeof FRAME_DIRECTIVES)[number];

/** The rules of a frame. */
export interface FrameRules {
  /** The rights of the scripts of the frame. A frame with no `allow-scripts` has no API, no data and no height of its own. */
  readonly rights: readonly FrameRight[];
  /** The sources of each directive of a Content Security Policy, for example `{ "img-src": ["data:"] }`. */
  readonly content?: Readonly<Partial<Record<FrameDirective, readonly string[]>>> | undefined;
}

/** A bad rule: its place as a JSON Pointer, and the problem in words. */
export interface FrameRuleProblem {
  readonly pointer: string;
  readonly words: string;
}

/** The rules of a frame when the page gives none: scripts, forms and popups, and the policy of the page. */
export const FRAME_RULES: FrameRules = { rights: ["allow-scripts", "allow-forms", "allow-popups"] };

/** The rules of a frame that loads nothing: its scripts and its styles are in the HTML, its images and its fonts are `data:` addresses, and it opens no window. */
export const CLOSED_FRAME_RULES: FrameRules = {
  rights: ["allow-scripts"],
  content: {
    "default-src": ["'none'"],
    "script-src": ["'unsafe-inline'"],
    "style-src": ["'unsafe-inline'"],
    "img-src": ["data:"],
    "font-src": ["data:"],
    "form-action": ["'none'"],
    "base-uri": ["'none'"],
  },
};

const INLINE = "'unsafe-inline'";
/** A source has no space, no comma and no semicolon, because these characters end a source, a policy or a directive. */
const SOURCE = /^[!-+\--:<-~]+$/;
/** The sources that switch `'unsafe-inline'` off. */
const NO_INLINE = /^'(?:nonce-|sha(?:256|384|512)-|strict-dynamic')/i;

const pointer = (...path: readonly (string | number)[]): string => path.map((part) => `/${String(part).replace(/~/g, "~0").replace(/\//g, "~1")}`).join("");
const isIn = (names: readonly string[], value: unknown): boolean => typeof value === "string" && names.includes(value);

/** This function names each bad rule of a record, for example of a record from a settings file. An empty list is a good record. */
export function frameRuleProblems(rules: FrameRules): readonly FrameRuleProblem[] {
  if (Object(rules) !== rules) return [{ pointer: "", words: "expected { rights, content }" }];
  const out: FrameRuleProblem[] = [];
  const bad = (path: readonly (string | number)[], words: string): void => void out.push({ pointer: pointer(...path), words });
  for (const key of Object.keys(rules)) if (key !== "rights" && key !== "content") bad([key], "expected no other field");
  // The type gives the shape, and a file can still hold a different one. So each list is read as an unknown value.
  const { rights }: { readonly rights: unknown } = rules;
  const content: Readonly<Record<string, unknown>> = rules.content === undefined ? {} : rules.content;
  if (!Array.isArray(rights)) bad(["rights"], "expected a list of rights");
  else {
    rights.forEach((right: unknown, i) => {
      if (!isIn(FRAME_RIGHTS, right)) bad(["rights", i], `expected one of ${FRAME_RIGHTS.join(", ")}`);
      else if (rights.indexOf(right) !== i) bad(["rights", i], "expected each right one time");
    });
  }
  // A list or a text here gives no policy at all, so it is a bad rule and not an empty one.
  if (Object(content) !== content || Array.isArray(content)) return [...out, { pointer: "/content", words: "expected the sources of each directive" }];
  for (const [directive, sources] of Object.entries(content)) {
    if (!isIn(FRAME_DIRECTIVES, directive)) bad(["content", directive], `expected one of ${FRAME_DIRECTIVES.join(", ")}`);
    else if (!Array.isArray(sources) || sources.length === 0) bad(["content", directive], "expected a list with one source or more. The source 'none' refuses each address");
    else {
      sources.forEach((source: unknown, i) => {
        if (typeof source !== "string" || !SOURCE.test(source)) bad(["content", directive, i], "expected a source with no space, no comma and no semicolon");
        else if (source.toLowerCase() === "'none'" && sources.length > 1) bad(["content", directive, i], "expected 'none' alone");
      });
    }
  }
  // The script and the base style of the module are in the head of the frame. A policy that refuses them gives an empty frame with no word.
  const own = Array.isArray(rights) && rights.includes("allow-scripts") ? (["script-src", "style-src"] as const) : (["style-src"] as const);
  for (const directive of own) {
    const name = Object.hasOwn(content, directive) ? directive : "default-src";
    const sources = Object.hasOwn(content, name) ? content[name] : undefined;
    if (!Array.isArray(sources)) continue;
    // A browser reads a keyword of a policy in each case.
    if (!sources.some((source) => String(source).toLowerCase() === INLINE) || sources.some((source) => NO_INLINE.test(String(source)))) bad(["content", name], `expected ${INLINE} for ${directive}, with no nonce and no hash, because the frame has its own script and style`);
  }
  return out;
}

/** This function refuses bad rules with the words of each problem. */
function checked(rules: FrameRules): FrameRules {
  const problems = frameRuleProblems(rules);
  if (problems.length > 0) throw new RangeError(`The rules of a frame are not good. ${problems.map(({ pointer: at, words }) => `${at === "" ? "The root" : at}: ${words}.`).join(" ")}`);
  return rules;
}

/** This function gives the value of the attribute `sandbox` of a frame. A bad rule is refused. */
export const frameSandbox = (rules: FrameRules = FRAME_RULES): string => checked(rules).rights.join(" ");

/** This function gives the Content Security Policy of a frame, or an empty text for rules with no `content`. A bad rule is refused. */
export const framePolicy = (rules: FrameRules = FRAME_RULES): string =>
  Object.entries(checked(rules).content ?? {})
    .map(([directive, sources]) => `${directive} ${sources.join(" ")}`)
    .join("; ");
