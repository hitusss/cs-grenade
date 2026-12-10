import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, defineProject, lazyPlugins } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // jsquash loads its WebAssembly from a URL next to its module, which prebundling would break.
  optimizeDeps: { exclude: ["@jsquash/webp"] },
  environments: {
    ssr: {
      optimizeDeps: {
        // Alchemy's worker reload can mix React instances when Vite discovers a new SSR dependency.
        noDiscovery: true,
        include: [
          "react",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "react-dom",
          "react-dom/server",
          "@base-ui/react > @base-ui/utils > use-sync-external-store/shim",
          "@base-ui/react > @base-ui/utils > use-sync-external-store/shim/with-selector",
          "@tanstack/react-router > @tanstack/react-store",
        ],
      },
    },
  },
  plugins: lazyPlugins(() => [devtools(), tailwindcss(), tanstackStart(), viteReact()]) ?? [],
  test: {
    projects: [
      defineProject({
        test: {
          name: "browser",
          include: ["tests/browser/**/*.browser.{ts,tsx}"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            screenshotDirectory: ".vitest/screenshots",
          },
        },
      }),
    ],
  },
});
