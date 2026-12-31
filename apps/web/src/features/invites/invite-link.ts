import type { InviteSecret } from "@cs-grenade/contracts/invites";

export const inviteLinkOf = (secret: InviteSecret): string =>
  `${window.location.origin}/invite/${secret}`;
