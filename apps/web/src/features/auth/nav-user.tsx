import type { User } from "better-auth";

import { Link } from "@tanstack/react-router";
import { Effect } from "effect";
import { ChevronsUpDownIcon, LogOutIcon, UserIcon } from "lucide-react";
import { useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { MemberAvatar } from "@/features/members/member-avatar";
import { signOut as endSession } from "./actions";

export function NavUser({ user }: { user: User }) {
  const { isMobile } = useSidebar();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  async function signOut() {
    setIsSigningOut(true);
    setSignOutFailed(false);
    if (await Effect.runPromise(Effect.isSuccess(endSession()))) return;
    setIsSigningOut(false);
    setSignOutFailed(true);
  }
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}
          >
            <MemberAvatar member={user} />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs">{user.email}</span>
            </div>
            <ChevronsUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <MemberAvatar member={user} />
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{user.name}</span>
                    <span className="truncate text-xs">{user.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={<Link to="/members/$memberId" params={{ memberId: user.id }} />}
            >
              <UserIcon /> Profile
            </DropdownMenuItem>
            <DropdownMenuItem onClick={signOut} disabled={isSigningOut}>
              <LogOutIcon />
              {isSigningOut ? "Logging out…" : "Log out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {signOutFailed && (
          <p role="alert" className="px-2 text-xs text-destructive">
            Could not log out. Please try again.
          </p>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
