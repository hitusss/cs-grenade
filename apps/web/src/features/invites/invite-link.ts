import { Base64Url } from "effect/encoding";

import { InviteId, inviteIdBytes } from "@cs-grenade/contracts/invites";

export const newInviteId = (): InviteId =>
  InviteId.make(Base64Url.encode(crypto.getRandomValues(new Uint8Array(inviteIdBytes))));

export const inviteLink = (inviteId: string): string =>
  `${window.location.origin}/invite/${inviteId}`;
