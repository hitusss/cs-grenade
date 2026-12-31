import { Effect } from "effect";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { InviteSecret } from "@cs-grenade/contracts/invites";
import { hashInviteSecret, Rejection } from "@cs-grenade/sync";

import { CreateInviteDialog } from "@/features/invites/create-invite-dialog";
import { failedQuery, refusedMutation, zero } from "./fake-zero";
import { roleNamed } from "./role-named";
import { createTestRoot } from "./test-root";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const players = roleNamed({ id: "players", name: "Players", rank: 2 });
const coaches = roleNamed({ id: "coaches", name: "Coaches", rank: 1 });

const openDialog = async () => {
  root.render(
    <AsOwner>
      <CreateInviteDialog />
    </AsOwner>,
  );
  await page.getByRole("button", { name: "Create Invite" }).click();
};

beforeEach(() => zero.show({ ...accessResults({ ownerId: "owner" }), "roles.list": [] }));

test("after an Invite is created, opening the dialog again creates a new one", async () => {
  await openDialog();

  const links = new globalThis.Set<string>();

  for (const close of ["Done", "Close"]) {
    if (page.getByRole("dialog").elements().length === 0) {
      await page.getByRole("button", { name: "Create Invite" }).click();
    }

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

  expect(zero.mutate).toHaveBeenCalledTimes(2);
  expect(links.size).toBe(2);
});

test("the server receives only the hash of the secret in the Invite link", async () => {
  await openDialog();
  await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();
  const link = page.getByRole("textbox", { name: "Invite link" });
  await expect.element(link).toHaveValue(expect.stringContaining("/invite/"));

  const input = link.element();
  const url = input instanceof HTMLInputElement ? input.value : "";
  const secret = InviteSecret.make(url.slice(url.lastIndexOf("/") + 1));
  const secretHash = await Effect.runPromise(hashInviteSecret(secret));

  const sent = JSON.stringify(zero.mutate.mock.calls);
  expect(sent).toContain(secretHash);
  expect(sent).not.toContain(secret);
});

test("copying an Invite link the browser blocks tells the Member to copy it themselves", async () => {
  const writeText = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"))
    .mockResolvedValueOnce();
  await openDialog();
  await page.getByRole("dialog").getByRole("button", { name: "Create Invite" }).click();

  const copy = page.getByRole("button", { name: "Copy Invite link" });
  const alert = page.getByRole("alert");
  await copy.click();
  await expect
    .element(alert)
    .toHaveTextContent(
      "Could not copy because the browser blocked access to the clipboard. Select the text and copy it yourself.",
    );

  await copy.click();
  await expect.element(copy).toHaveTextContent("Copied");
  await expect.element(alert).not.toBeInTheDocument();
  writeText.mockRestore();
});

test("a refused Invite never displays a shareable link", async () => {
  zero.mutate.mockReturnValueOnce(
    refusedMutation(Rejection.cases.CannotCreateInvite.make({ inviteId: "refused-invite" })),
  );
  await openDialog();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent("You can't create Invites. Ask the Owner to review your Permissions.");
  await expect.element(dialog.getByLabelText("Invite link")).not.toBeInTheDocument();
});

test.each([
  {
    who: "Members who can revoke it",
    permissions: ["invite.create", "invite.delete"],
    nextStep: "Check Invites for the new Invite, revoke it if it is there, then create another.",
  },
  {
    who: "Members who can't revoke it",
    permissions: ["invite.create"],
    nextStep:
      "Check Invites for the new Invite. If it is there, ask a Member who can revoke Invites to revoke it, then create another.",
  },
] as const)("an Invite that may exist is explained to $who", async ({ permissions, nextStep }) => {
  zero.show(accessResults({ ownerId: "someone", permissions }));
  zero.mutate.mockImplementationOnce(() => {
    throw new Error("connection closed");
  });
  await openDialog();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent(`An unexpected error interrupted sending the Invite. ${nextStep}`);
});

test("an Invite carries the chosen Roles and expiry, and reopening the dialog clears them", async () => {
  zero.show({ "roles.list": [players, coaches] });
  await openDialog();

  const dialog = page.getByRole("dialog");
  const playersChoice = dialog.getByRole("checkbox", { name: "Players" });
  const coachesChoice = dialog.getByRole("checkbox", { name: "Coaches" });
  await playersChoice.click();
  await coachesChoice.click();
  await playersChoice.click();
  await dialog.getByRole("combobox", { name: "Expire after" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      args: expect.objectContaining({ lifetime: "1h", roleIds: ["coaches"] }),
    }),
  );

  await page.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(coachesChoice).not.toBeChecked();
  await expect
    .element(dialog.getByRole("combobox", { name: "Expire after" }).getByText("7 days"))
    .toBeVisible();
});

test("a chosen Role that was deleted stays listed until the Member clears it", async () => {
  zero.show({ "roles.list": [players, coaches] });
  await openDialog();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Players" }).click();
  zero.show({ "roles.list": [coaches] });

  const create = dialog.getByRole("button", { name: "Create Invite" });
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent(
      "You can't give a Role you chose any more. Clear the unavailable Roles to create the Invite.",
    );
  await expect.element(create).toBeDisabled();

  await dialog.getByRole("checkbox", { name: "Deleted Role (unavailable)" }).click();
  await expect.element(dialog.getByRole("alert")).not.toBeInTheDocument();
  await create.click();
  await expect.element(page.getByRole("heading", { name: "Invite created" })).toBeVisible();
  expect(zero.mutate).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ args: expect.objectContaining({ roleIds: [] }) }),
  );
});

test("Roles that fail to load are explained and can be loaded again", async () => {
  const retry = vi.fn();
  zero.setDetails({ "roles.list": failedQuery(retry) });
  await openDialog();

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load Roles because the server could not answer the request. Try again.",
    );
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
});

test("the dialog stays open while an Invite is created, so its link is never lost", async () => {
  let confirm = () => {};
  zero.mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: new Promise((resolve) => {
      confirm = () => resolve({ type: "success" });
    }),
  });
  await openDialog();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create Invite" }).click();
  await expect.element(dialog.getByRole("button", { name: "Creating…" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await dialog.getByRole("button", { name: "Close" }).click();
  confirm();

  await expect.element(dialog.getByRole("textbox", { name: "Invite link" })).toBeVisible();
});
