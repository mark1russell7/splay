import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The Pages workflow sets SITE_BASE to "/splay". A local build uses the root.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const base = env["SITE_BASE"] ? `${env["SITE_BASE"].replace(/\/$/, "")}/` : "/";
const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { version: string };

// The page runs the source of the package (../src), so the site shows the code of this commit. Each alias matches one
// entry exactly, because a plain key also matches each path that starts with it.
export const alias = [
  { find: /^@mark1russell7\/splay$/, replacement: fileURLToPath(new URL("../src/index.ts", import.meta.url)) },
  { find: /^@mark1russell7\/splay\/shapes$/, replacement: fileURLToPath(new URL("../src/shapes.ts", import.meta.url)) },
  { find: /^@mark1russell7\/splay\/bind$/, replacement: fileURLToPath(new URL("../src/bind.ts", import.meta.url)) },
  { find: /^@mark1russell7\/splay\/bind-query$/, replacement: fileURLToPath(new URL("../src/bind-query.ts", import.meta.url)) },
  { find: /^@mark1russell7\/splay\/sounds$/, replacement: fileURLToPath(new URL("../src/sounds.ts", import.meta.url)) },
  { find: /^@mark1russell7\/splay\/frame$/, replacement: fileURLToPath(new URL("../src/frame.ts", import.meta.url)) },
];

// The site has one page: the playground, the layout panel, the steps and the API. The deploy adds `status/` and `releases/`.
export default defineConfig({
  base,
  resolve: { alias },
  build: { target: "es2022" },
  define: {
    __BUILD__: JSON.stringify({ sha: (env["GITHUB_SHA"] ?? "local").slice(0, 7), date: new Date().toISOString().slice(0, 10), version: pkg.version }),
  },
});
