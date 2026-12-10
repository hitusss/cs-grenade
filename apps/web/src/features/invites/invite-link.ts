import * as Base64Url from "effect/encoding/Base64Url";

import { inviteIdBytes } from "@cs-grenade/contracts";

export const newInviteId = (): string =>
  Base64Url.encode(crypto.getRandomValues(new Uint8Array(inviteIdBytes)));

export const inviteLink = (inviteId: string): string =>
  `${window.location.origin}/invite/${inviteId}`;
