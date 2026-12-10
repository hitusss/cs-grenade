import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { CreateInviteDialog } from "@/features/invites/create-invite-dialog";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => ({ useQuery: () => [[]] }));
vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: "owner", roles: [] }),
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => root.render(null));

test("after an Invite is created, opening the dialog again creates a new one", async () => {
  const mutate = vi.fn();
  root.render(<CreateInviteDialog mutate={mutate} />);

  for (const close of ["Done", "Close"]) {
    await page.getByRole("button", { name: "Create Invite" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();
    await expect.element(page.getByRole("heading", { name: "Invite created" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: close }).first().click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  }

  expect(mutate).toHaveBeenCalledTimes(2);
  const [first, second] = mutate.mock.calls.map(([request]) => request.args.id);
  expect(first).not.toEqual(second);
});
