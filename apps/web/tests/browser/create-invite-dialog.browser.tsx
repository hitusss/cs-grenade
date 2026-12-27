import { Effect, Option } from "effect";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { InviteSecret } from "@cs-grenade/contracts/invites";
import { hashInviteSecret, Rejection, resolveAccess } from "@cs-grenade/sync";

import { CreateInviteDialog } from "@/features/invites/create-invite-dialog";
import { MutationServerError, type SubmitMutation } from "@/features/sync/mutation";

import "@/styles.css";

const synced = vi.hoisted(() => ({ roles: [] as unknown[] }));

vi.mock("@rocicorp/zero/react", () => ({ useQuery: () => [synced.roles] }));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: Option.some("owner"), roles: [] }),
}));

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => {
  synced.roles = [];
  flushSync(() => root.render(null));
});

test("after an Invite is created, opening the dialog again creates a new one", async () => {
  const mutate = vi.fn(() => Effect.void);
  root.render(<CreateInviteDialog mutate={mutate} />);

  const links = new globalThis.Set<string>();

  for (const close of ["Done", "Close"]) {
    await page.getByRole("button", { name: "Create Invite" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();
    await expect.element(page.getByRole("heading", { name: "Invite created" })).toBeVisible();

    const link = page.getByRole("textbox", { name: "Invite link" }).element();
    expect(link).toBeInstanceOf(HTMLInputElement);
    if (link instanceof HTMLInputElement) {
      links.add(link.value);
    }

    await page.getByRole("dialog").getByRole("button", { name: close }).first().click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  }

  expect(mutate).toHaveBeenCalledTimes(2);
  expect(links.size).toBe(2);
});

test("the server receives only the hash of the secret in the Invite link", async () => {
  let sent = "";
  const mutate: SubmitMutation = (request) => {
    sent = JSON.stringify(request.args);

    return Effect.void;
  };
  root.render(<CreateInviteDialog mutate={mutate} />);

  await page.getByRole("button", { name: "Create Invite" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();
  const link = page.getByRole("textbox", { name: "Invite link" });
  await expect.element(link).toHaveValue(expect.stringContaining("/invite/"));

  const input = link.element();
  const url = input instanceof HTMLInputElement ? input.value : "";
  const secret = InviteSecret.make(url.slice(url.lastIndexOf("/") + 1));
  const secretHash = await Effect.runPromise(hashInviteSecret(secret));

  expect(sent).toContain(secretHash);
  expect(sent).not.toContain(secret);
});

test("a refused Invite never displays a shareable link", async () => {
  const failure = new MutationServerError({
    reason: Option.some(Rejection.cases.CannotCreateInvite.make({ inviteId: "refused-invite" })),
    cause: "denied",
  });
  root.render(<CreateInviteDialog mutate={() => Effect.fail(failure)} />);

  await page.getByRole("button", { name: "Create Invite" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent(
      "Your Roles do not grant Permission to create Invites. Ask the Owner to review your Permissions.",
    );
  await expect.element(dialog.getByLabelText("Invite link")).not.toBeInTheDocument();
});

test("an Invite carries the chosen Roles and expiry, and reopening the dialog clears them", async () => {
  synced.roles = [
    { id: "players", name: "Players", color: null, rank: 2, updatedAt: null, rolePermissions: [] },
    { id: "coaches", name: "Coaches", color: null, rank: 1, updatedAt: null, rolePermissions: [] },
  ];
  const sent: unknown[] = [];
  const mutate: SubmitMutation = (request) => {
    sent.push(request.args);

    return Effect.void;
  };
  root.render(<CreateInviteDialog mutate={mutate} />);
  await page.getByRole("button", { name: "Create Invite" }).click();

  const dialog = page.getByRole("dialog");
  const players = dialog.getByRole("checkbox", { name: "Players" });
  const coaches = dialog.getByRole("checkbox", { name: "Coaches" });
  await players.click();
  await coaches.click();
  await players.click();
  await dialog.getByRole("combobox", { name: "Expire after" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  expect(sent).toEqual([expect.objectContaining({ lifetime: "1h", roleIds: ["coaches"] })]);

  await page.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(coaches).not.toBeChecked();
  await expect
    .element(dialog.getByRole("combobox", { name: "Expire after" }).getByText("7 days"))
    .toBeVisible();
});
