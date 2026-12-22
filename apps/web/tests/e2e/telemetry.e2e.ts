import { expect, test } from "@playwright/test";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";

test("navigation submits the final CLS measurement even for a stable layout", async ({ page }) => {
  await page.addInitScript((path) => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      if (input === path && init?.keepalive && typeof init.body === "string") {
        sessionStorage.setItem("lastBatch", init.body);
        return Promise.resolve(new Response(null, { status: 204 }));
      }

      return send(input, init);
    };
  }, browserTelemetryPath);
  await page.route("**/telemetry-fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<p>First paint</p><script type="module">
      import {startBrowserTelemetry} from '/src/features/observability/browser.ts';
      startBrowserTelemetry();
      document.title = 'Ready';
    </script>`,
    }),
  );
  await page.goto("/telemetry-fixture");
  await expect(page).toHaveTitle("Ready");
  await page.waitForFunction(
    () => performance.getEntriesByName("first-contentful-paint").length > 0,
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.reload();
  const batch = await page.evaluate(() => sessionStorage.getItem("lastBatch"));
  expect(JSON.parse(batch ?? "[]")).toContainEqual({ type: "CLS", value: 0 });
});
