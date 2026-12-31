import type { Permission } from "@cs-grenade/contracts/access";

import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { SidebarProvider } from "@/components/ui/sidebar";
import { AccessProvider } from "@/features/access/access-provider";
import { NavSettings } from "@/features/settings/nav-settings";
import { zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { createTestRoot } from "./test-root";
import { accessResults } from "./viewer";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const open = (permissions: ReadonlyArray<Permission>) => {
  zero.show(accessResults({ ownerId: "owner", permissions }));
  root.render(
    <InRouter>
      <SidebarProvider>
        <AccessProvider userId="viewer">
          <NavSettings />
        </AccessProvider>
      </SidebarProvider>
    </InRouter>,
  );
};

const link = (name: string) => page.getByRole("link", { name });

test("shows only the settings a Member can open", async () => {
  open(["member.read"]);
  await expect.element(link("Members")).toBeVisible();
  await expect.element(link("Roles")).not.toBeInTheDocument();
  await expect.element(link("Invites")).not.toBeInTheDocument();
});

test("shows Invites to Members who can create them", async () => {
  open(["invite.create"]);
  await expect.element(link("Invites")).toBeVisible();
});
