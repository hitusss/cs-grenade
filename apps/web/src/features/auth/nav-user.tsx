import type { User } from "better-auth";

import { Link } from "@tanstack/react-router";
import { Effect, Schema } from "effect";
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
import { useLifetime } from "@/hooks/use-lifetime";
import { signOut as endSession } from "./auth-actions";

const SignOut = Schema.TaggedUnion({
  Idle: {},
  SigningOut: {},
  Failed: { message: Schema.String },
});
type SignOut = typeof SignOut.Type;

export function NavUser({ user }: { user: User }) {
  const { isMobile } = useSidebar();
  const [state, setState] = useState<SignOut>(() => SignOut.cases.Idle.make({}));
  const lifetime = useLifetime();
  const isSigningOut = SignOut.guards.SigningOut(state);

  function signOut() {
    const signal = lifetime.current;
    if (!signal) {
      return;
    }

    setState(SignOut.cases.SigningOut.make({}));

    const failed = (message: string) =>
      Effect.sync(() => setState(SignOut.cases.Failed.make({ message })));

    endSession().pipe(
      Effect.catchTags({
        AuthRequestFailed: () =>
          failed(
            "Could not sign out because the request failed. Check your connection and try again.",
          ),
        AuthRequestRejected: () =>
          failed(
            "Could not sign out because the server rejected the request. Reload the page to check your session.",
          ),
      }),
      Effect.satisfiesErrorType<never>(),
      (effect) => Effect.runFork(effect, { signal }),
    );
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
              {isSigningOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {SignOut.guards.Failed(state) && (
          <p role="alert" className="px-2 text-xs text-destructive">
            {state.message}
          </p>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
