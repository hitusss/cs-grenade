import type { ReactNode } from "react";

import { expect, test, vi } from "vite-plus/test";

import { startBrowserTelemetry } from "@/features/observability/browser";
import { SyncProvider } from "@/features/sync/sync-provider";
import { createTestRoot } from "./test-root";

const connecting = vi.hoisted(() => ({
  connection: {
    state: { current: { name: "connecting" }, subscribe: () => () => {} },
  },
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => connecting,
  ZeroProvider: ({ children }: { readonly children: ReactNode }) => children,
}));

const root = createTestRoot();

test("leaving while sync is still connecting reports the wait before the page is gone", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 0 });
  const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  startBrowserTelemetry({ current: () => "/maps", at: () => "/maps" });
  root.render(
    <SyncProvider userId="member-1">
      <p>Maps</p>
    </SyncProvider>,
  );
  await expect.poll(() => root.container.textContent).toBe("Maps");
  vi.setSystemTime(7000);

  window.dispatchEvent(new PageTransitionEvent("pagehide"));

  const sent = JSON.stringify(send.mock.calls);
  send.mockRestore();
  vi.useRealTimers();
  expect(sent).toContain("syncAbandoned");
});
