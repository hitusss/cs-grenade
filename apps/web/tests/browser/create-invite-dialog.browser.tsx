import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { CreateInviteDialog } from "@/features/invites/create-invite-dialog";
import { MutationServerError } from "@/features/sync/mutation";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => ({ useQuery: () => [[]] }));
vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: "owner", roles: [] }),
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => root.render(null));

test("after an Invite is created, opening the dialog again creates a new one", async () => {
  const mutate = vi.fn(() => Effect.void);
  root.render(<CreateInviteDialog mutate={mutate} />);

  const links = new Set<string>();
  for (const close of ["Done", "Close"]) {
    await page.getByRole("button", { name: "Create Invite" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();
    await expect.element(page.getByRole("heading", { name: "Invite created" })).toBeVisible();
    const link = page.getByRole("textbox", { name: "Invite link" }).element();
    expect(link).toBeInstanceOf(HTMLInputElement);
    if (link instanceof HTMLInputElement) links.add(link.value);
    await page.getByRole("dialog").getByRole("button", { name: close }).first().click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  }

  expect(mutate).toHaveBeenCalledTimes(2);
  expect(links.size).toBe(2);
});

test("a refused Invite never displays a shareable link", async () => {
  const failure = new MutationServerError({ message: "Invite refused", cause: "denied" });
  root.render(<CreateInviteDialog mutate={() => Effect.fail(failure)} />);
  await page.getByRole("button", { name: "Create Invite" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(dialog.getByRole("alert")).toHaveTextContent("Invite refused");
  await expect.element(dialog.getByLabelText("Invite link")).not.toBeInTheDocument();
});
