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
        optimizeDeps: { include: ["effect/crypto"] },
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
