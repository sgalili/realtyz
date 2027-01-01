// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// A fingerprint of the app's source: the same code gives the same value in the preview and on the published site,
// so the preview can tell the Super Admin that a publish is waiting.
function sourceFingerprint(): string {
  const hash = createHash("sha256");
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (!name.endsWith(".test.ts") && !name.endsWith(".test.tsx")) hash.update(path).update(readFileSync(path));
    }
  };
  try { walk("src"); } catch { return "unknown"; }
  return hash.digest("hex").slice(0, 16);
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    // The MCP server stays a backend function at its fixed URL; this keeps bundling it.
    plugins: [mcpPlugin()],
    server: { hmr: { overlay: false } },
    define: { "import.meta.env.VITE_APP_SOURCE": JSON.stringify(sourceFingerprint()) },
    // The browser bundle came out as hundreds of tiny files (about 350 on the homepage). Google's renderer
    // stops loading files past its budget, a lazy import failed and the page rendered blank for Google.
    // Libraries go in one shared file and small app pieces are merged, so a page needs far fewer requests.
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  // Each icon was its own file: all icons in one small file.
                  { name: "icons", test: /node_modules[\\/]lucide-react[\\/]/ },
                  // The shared UI building blocks (buttons, inputs, dialogs) in one file.
                  { name: "ui", test: /src[\\/]components[\\/]ui[\\/]/ },
                ],
              },
            },
          },
        },
      },
    },
  },
});
