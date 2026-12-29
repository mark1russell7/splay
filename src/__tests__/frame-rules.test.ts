// Tests of the rules of a sandboxed frame. The probe of the site (site/src/check-probe.ts) tries to leave a frame in a real browser.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CLOSED_FRAME_RULES, FRAME_DIRECTIVES, FRAME_RIGHTS, FRAME_RULES, FRAME_SANDBOX, frameDocument, framePolicy, frameRuleProblems, frameSandbox, type FrameRules } from "../frame.js";

const pointers = (rules: unknown): string[] => frameRuleProblems(rules as FrameRules).map(({ pointer }) => pointer);
/** The rights that give a frame the origin or the window of its page. */
const REACH = ["allow-same-origin", "allow-top-navigation", "allow-top-navigation-by-user-activation", "allow-top-navigation-to-custom-protocols", "allow-popups-to-escape-sandbox", "allow-storage-access-by-user-activation"];

describe("the rules of a frame", () => {
  it("are good in both sets of the entry, and the first set is the attribute of a frame with no rules", () => {
    expect([frameRuleProblems(FRAME_RULES), frameRuleProblems(CLOSED_FRAME_RULES)]).toEqual([[], []]);
    expect([frameSandbox(), framePolicy()]).toEqual([FRAME_SANDBOX, ""]);
    expect(frameSandbox(CLOSED_FRAME_RULES)).toBe("allow-scripts");
    expect(framePolicy(CLOSED_FRAME_RULES)).toBe("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'");
  });

  it("refuse each right that reaches the page", () => {
    for (const right of REACH) {
      expect(pointers({ rights: ["allow-scripts", right] }), right).toEqual(["/rights/1"]);
      expect(() => frameSandbox({ rights: [right] } as never), right).toThrow("/rights/0: expected one of allow-scripts");
    }
  });

  it("give no right to the page and no second policy for any text that they accept (property)", async () => {
    const right = fc.oneof({ weight: 6, arbitrary: fc.constantFrom<string>(...FRAME_RIGHTS) }, { weight: 1, arbitrary: fc.constantFrom(...REACH) }, { weight: 1, arbitrary: fc.string() });
    const source = fc.oneof({ weight: 6, arbitrary: fc.constantFrom("'unsafe-inline'", "data:", "https://example.com/a.js", "*") }, { weight: 1, arbitrary: fc.string({ unit: "binary-ascii" }) });
    const content = fc.dictionary(fc.constantFrom<string>(...FRAME_DIRECTIVES, "sandbox"), fc.array(source, { maxLength: 3 }).map((list) => [...list, "'unsafe-inline'"]), { maxKeys: 4 });
    let good = 0;
    await fc.assert(
      fc.property(fc.uniqueArray(right, { maxLength: 4 }), content, (rights, sources) => {
        const rules = { rights, content: sources } as unknown as FrameRules;
        if (frameRuleProblems(rules).length > 0) {
          expect(() => frameDocument("", { rules })).toThrow(RangeError);
          return;
        }
        good += 1;
        expect(frameSandbox(rules).split(" ").filter((one) => one !== "" && !(FRAME_RIGHTS as readonly string[]).includes(one))).toEqual([]);
        // A browser splits a policy list at a comma, a policy at a semicolon, and a directive at a space.
        const policy = framePolicy(rules);
        expect(policy.includes(",")).toBe(false);
        expect(Object.fromEntries(policy.split(";").filter((one) => one !== "").map((one) => { const [name, ...list] = one.trim().split(/\s+/); return [name, list]; }))).toEqual(sources);
      }),
      { numRuns: 500 },
    );
    expect(good).toBeGreaterThan(50);
  });

  it("name each bad rule by its pointer", () => {
    const rights = ["allow-scripts"];
    const cases: [unknown, string[]][] = [
      [null, [""]],
      ["allow-scripts", [""]],
      [{ rights: "allow-scripts" }, ["/rights"]],
      [{ rights, more: 1 }, ["/more"]],
      [{ rights: ["allow-forms", "allow-forms"] }, ["/rights/1"]],
      [{ rights, content: [] }, ["/content"]],
      [{ rights, content: "img-src data:" }, ["/content"]],
      [{ rights, content: null }, ["/content"]],
      [{ rights, content: { "report-uri": ["/x"], "a/b~c": [] } }, ["/content/report-uri", "/content/a~1b~0c"]],
      [{ rights, content: { "img-src": [] } }, ["/content/img-src"]],
      [{ rights, content: { "img-src": ["data: https:", "data:,x", "data:;x", 3] } }, ["/content/img-src/0", "/content/img-src/1", "/content/img-src/2", "/content/img-src/3"]],
      [{ rights, content: { "img-src": ["data:", "'none'"] } }, ["/content/img-src/1"]],
      [JSON.parse('{ "rights": [], "content": { "__proto__": ["x"] } }'), ["/content/__proto__"]],
    ];
    expect(() => frameSandbox(null as never)).toThrow("The root: expected { rights, content }.");
    for (const [rules, expected] of cases) expect(pointers(rules), JSON.stringify(rules)).toEqual(expected);
  });

  it("refuse a policy that stops the script or the style of the frame itself", () => {
    const rights = ["allow-scripts"];
    expect(pointers({ rights, content: { "default-src": ["'none'"] } })).toEqual(["/content/default-src", "/content/default-src"]);
    expect(pointers({ rights, content: { "script-src": ["'self'"] } })).toEqual(["/content/script-src"]);
    expect(pointers({ rights, content: { "script-src": ["'unsafe-inline'", "'nonce-abc'"] } })).toEqual(["/content/script-src"]);
    // A keyword of a policy has no case.
    expect(pointers({ rights, content: { "default-src": ["'UNSAFE-INLINE'"] } })).toEqual([]);
    // A frame with no scripts can refuse each script.
    expect(pointers({ rights: [], content: { "script-src": ["'none'"], "style-src": ["'unsafe-inline'"] } })).toEqual([]);
  });

  it("go into the head before each style and script, with their quotes safe in the attribute", () => {
    const page = frameDocument("<p>x</p>", { rules: { rights: ["allow-scripts"], content: { "img-src": ['data:"><script>'] } } });
    expect(page).toContain('<meta http-equiv="Content-Security-Policy" content="img-src data:&quot;>&lt;script>">');
    const closed = frameDocument("<p>x</p>", { rules: CLOSED_FRAME_RULES, styles: ["/a.css"] });
    const at = closed.indexOf("Content-Security-Policy");
    expect(at).toBeGreaterThan(0);
    for (const later of ["<link", "<style", "<script", "<body"]) expect(closed.indexOf(later), later).toBeGreaterThan(at);
    expect(frameDocument("<p>x</p>")).not.toContain("Content-Security-Policy");
  });
});
