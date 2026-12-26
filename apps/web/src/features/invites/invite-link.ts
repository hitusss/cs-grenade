import type { InviteSecret } from "@cs-grenade/contracts/invites";

export const inviteLink = (secret: InviteSecret): string =>
  `${window.location.origin}/invite/${secret}`;
