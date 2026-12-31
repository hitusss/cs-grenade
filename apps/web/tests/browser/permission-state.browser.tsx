import type { QueryResultDetails } from "@rocicorp/zero";

import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { PermissionState } from "@/features/access/permission-state";
import { failedQuery, zero } from "./fake-zero";
import { createTestRoot } from "./test-root";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const show = ({
  instance,
  viewerRoles,
}: {
  readonly instance: QueryResultDetails;
  readonly viewerRoles: QueryResultDetails;
}) => {
  zero.show({ "access.instance": undefined, "access.viewerRoles": undefined });
  zero.setDetails({ "access.instance": instance, "access.viewerRoles": viewerRoles });
  root.render(<PermissionState action="view Maps" />);
};

const restricted = page.getByText("Access restricted");

test("access is not called restricted until both the Owner and Roles are known", async () => {
  show({ instance: { type: "complete" }, viewerRoles: { type: "unknown" } });
  await expect.element(page.getByText("Loading your Permissions…")).toBeVisible();
  expect(restricted.elements()).toHaveLength(0);

  show({ instance: { type: "unknown" }, viewerRoles: { type: "complete" } });
  await expect.element(page.getByText("Loading your Permissions…")).toBeVisible();
  expect(restricted.elements()).toHaveLength(0);

  show({ instance: { type: "complete" }, viewerRoles: { type: "complete" } });
  await expect.element(restricted).toBeVisible();
});

test("Permissions the server confirmed on an earlier visit still restrict access offline", async () => {
  show({ instance: { type: "cached" }, viewerRoles: { type: "cached" } });
  await expect.element(restricted).toBeVisible();
});

test("a failed Permissions check says so and retries only what failed", async () => {
  const retryInstance = vi.fn();
  const retryRoles = vi.fn();
  show({ instance: { type: "complete" }, viewerRoles: failedQuery(retryRoles) });

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load your Permissions because the server could not answer the request. Try again.",
    );
  expect(restricted.elements()).toHaveLength(0);
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retryRoles).toHaveBeenCalledOnce();

  show({ instance: failedQuery(retryInstance), viewerRoles: failedQuery(retryRoles) });
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retryInstance).toHaveBeenCalledOnce();
  expect(retryRoles).toHaveBeenCalledTimes(2);
});
