import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // TanStack Devtools already pipes console messages between the browser and server.
  // https://tanstack.com/devtools/latest/docs/vite-plugin#consolepiping
  server: { forwardConsole: false },
  optimizeDeps: {
    // Scan every source file at startup. Without an index.html, Vite only finds a route's dependencies when the
    // route first loads, and the re-optimization that follows can leave the page with two React instances.
    // https://vite.dev/config/dep-optimization-options#optimizedeps-entries
    entries: ["src/**/*.{ts,tsx}"],
    // Prebundling breaks how jSquash loads its WebAssembly.
    // https://github.com/jamsinclair/jSquash#issues-with-vite-and-vue-build-environments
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
          // Prebundling the Effect test adapter can give it its own copy of Vitest, which it re-exports:
          // @effect/vitest/src/index.ts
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
