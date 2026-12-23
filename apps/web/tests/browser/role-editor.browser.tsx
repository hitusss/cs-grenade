import { Option } from "effect";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { RoleEditor } from "@/features/roles/role-editor";

import "@/styles.css";

const role = {
  id: "support",
  name: "Support",
  color: null,
  rank: 1,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [],
};
const access = resolveAccess({ userID: "owner", ownerID: Option.some("owner"), roles: [] });

const container = document.body.appendChild(document.createElement("div"));
const root = createRoot(container);
afterEach(() => flushSync(() => root.render(null)));

test("a blank Role name says what is missing until a name is entered", async () => {
  root.render(<RoleEditor role={role} access={access} onSave={vi.fn()} onDelete={vi.fn()} />);

  const name = page.getByRole("textbox", { name: "Role name" });
  await expect.element(name).toBeVisible();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

  await name.fill(" ");
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("The Role name is missing. Enter a name.");

  await name.fill("Entry");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});
