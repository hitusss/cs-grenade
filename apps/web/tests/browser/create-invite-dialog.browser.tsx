import { Effect } from "effect";
import { flushSync } from "react-dom";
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
afterEach(() => flushSync(() => root.render(null)));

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

test("an unexpected defect allows another attempt without exposing the cause", async () => {
  root.render(<CreateInviteDialog mutate={() => Effect.die(new Error("private link"))} />);
  await page.getByRole("button", { name: "Create Invite" }).click();
  const dialog = page.getByRole("dialog");
  const create = dialog.getByRole("button", { name: "Create Invite" });
  await create.click();
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent("Could not save changes. Try again.");
  await expect.element(create).toBeEnabled();
  await expect.element(dialog.getByLabelText("Invite link")).not.toBeInTheDocument();
});

test("closing a pending Invite interrupts its confirmation", async () => {
  const interrupted = vi.fn();
  root.render(
    <CreateInviteDialog
      mutate={() => Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted)))}
    />,
  );
  await page.getByRole("button", { name: "Create Invite" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(dialog.getByRole("button", { name: "Creating…" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect.poll(() => interrupted.mock.calls.length).toBe(1);
});
