import type { QueryResultDetails } from "@rocicorp/zero";

import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { PermissionState } from "@/features/access/permission-state";

const details = vi.hoisted((): globalThis.Record<string, QueryResultDetails> => ({}));

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: (request: { query: { queryName: string } }) => [
    undefined,
    details[request.query.queryName],
  ],
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);

afterEach(() => root.render(null));

const failed = (retry: () => void): QueryResultDetails => ({
  type: "error",
  retry,
  refetch: retry,
  error: { type: "app", message: "" },
});

const show = (instance: QueryResultDetails, viewerRoles: QueryResultDetails) => {
  details["access.instance"] = instance;
  details["access.viewerRoles"] = viewerRoles;
  root.render(<PermissionState action="view Maps" />);
};

const restricted = page.getByText("Access restricted");

test("access is not called restricted until both the Owner and Roles are known", async () => {
  show({ type: "complete" }, { type: "unknown" });
  await expect.element(page.getByText("Loading your Permissions…")).toBeVisible();
  expect(restricted.elements()).toHaveLength(0);

  show({ type: "unknown" }, { type: "complete" });
  await expect.element(page.getByText("Loading your Permissions…")).toBeVisible();
  expect(restricted.elements()).toHaveLength(0);

  show({ type: "complete" }, { type: "complete" });
  await expect.element(restricted).toBeVisible();
});

test("Permissions the server confirmed on an earlier visit still restrict access offline", async () => {
  show({ type: "cached" }, { type: "cached" });
  await expect.element(restricted).toBeVisible();
});

test("a failed Permissions check says so and retries only what failed", async () => {
  const retryInstance = vi.fn();
  const retryRoles = vi.fn();
  show({ type: "complete" }, failed(retryRoles));

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load your Permissions because the server could not answer the request. Try again.",
    );
  expect(restricted.elements()).toHaveLength(0);
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retryRoles).toHaveBeenCalledOnce();

  show(failed(retryInstance), failed(retryRoles));
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retryInstance).toHaveBeenCalledOnce();
  expect(retryRoles).toHaveBeenCalledTimes(2);
});
