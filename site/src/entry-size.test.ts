// The size budget of each entry of the package. A page loads an entry one time, so a new import in an entry costs each page.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/**
 * The largest size of each entry in bytes, as Vite builds a library and after gzip, with the code of its imports. The peer packages are not in it.
 * Each number is the size of 2026-12-28 (`./live`: 2026-12-29, `./dom`: 2026-12-30) and about 10 % more. A larger number needs a reason in the pull request.
 */
const BUDGET: Readonly<Record<string, number>> = {
  ".": 1050,
  "./shapes": 18050,
  "./bind": 20250,
  "./bind-query": 4350,
  "./bind-live": 10800,
  "./live": 9050,
  "./catalog": 23200,
  "./records": 1080,
  "./chart": 21450,
  "./chart-viewers": 1700,
  "./element": 1950,
  "./dom": 1300,
  "./kit": 9300,
  "./kit-clock": 400,
  "./kit-drag": 1950,
  "./kit-render": 1150,
  "./links": 300,
  "./frame": 9650,
  "./sounds": 4100,
  "./react": 1550,
};

const root = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as { exports: Record<string, string | { import: string }>; peerDependencies: Record<string, string> };
const peers = Object.keys(pkg.peerDependencies);
/** The entries with code, each with its source file. */
const entries = Object.entries(pkg.exports).flatMap(([name, target]) => (typeof target === "string" ? [] : [{ name, file: target.import.replace("./dist/", "src/").replace(/\.js$/, ".ts") }]));

/** This function gives the size of an entry with each of its exports. */
async function sizeOf(file: string): Promise<number> {
  const made = await build({
    configFile: false,
    logLevel: "silent",
    root: fileURLToPath(root),
    build: {
      write: false,
      minify: true,
      target: "es2022",
      lib: { entry: fileURLToPath(new URL(file, root)), formats: ["es"], fileName: "entry" },
      rollupOptions: { external: (id) => peers.some((peer) => id === peer || id.startsWith(`${peer}/`)) },
    },
  });
  const outputs = (Array.isArray(made) ? made : [made]).flatMap((one) => ("output" in one ? one.output : []));
  return gzipSync(outputs.map((part) => (part.type === "chunk" ? part.code : "")).join("")).length;
}

/** The stop of one build in ms. It is no speed gate: a slow runner needs more than the 5 s of the test program. */
const BUILD_STOP = 60_000;

describe("the size of an entry", () => {
  it("has a budget for each entry, and no budget for an entry that is gone", () => {
    expect(Object.keys(BUDGET).sort()).toEqual(entries.map(({ name }) => name).sort());
  });

  it.each(entries)("$name stays in its budget", async ({ name, file }) => {
    const size = await sizeOf(file);
    expect(size, `${name} has ${size} bytes`).toBeGreaterThan(0);
    expect(size, `${name} has ${size} bytes`).toBeLessThanOrEqual(BUDGET[name] ?? 0);
  }, BUILD_STOP);
});
