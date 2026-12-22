import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // TanStack Devtools already pipes console messages between the browser and server.
  server: { forwardConsole: false },
  optimizeDeps: {
    // Scan every source file at startup. Without an index.html, Vite only finds a route's dependencies when the
    // route first loads, and the re-optimization that follows can leave the page with two React instances.
    entries: ["src/**/*.{ts,tsx}"],
    // jsquash loads its WebAssembly from a URL next to its module, which prebundling would break.
    exclude: ["@jsquash/webp"],
  },
  environments: {
    ssr: {
      optimizeDeps: {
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
    maxWorkers: 2,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.{ts,tsx}"],
          environment: "node",
        },
      },
      {
        extends: true,
        optimizeDeps: {
          include: ["effect/crypto"],
          // Prebundling the Effect test adapter can give it a separate Vitest runner.
          exclude: ["@effect/vitest"],
        },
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
      },
    ],
  },
});
