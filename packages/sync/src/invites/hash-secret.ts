import type { InviteSecret } from "@cs-grenade/contracts/invites";

import { Effect } from "effect";
import { Digest } from "effect/crypto";

import { InviteSecretHash } from "@cs-grenade/contracts/invites";

export const hashInviteSecret = Effect.fnUntraced(function* (secret: InviteSecret) {
  const digest = yield* Digest.Digest;
  const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(secret));

  return InviteSecretHash.make(hash);
}, Effect.provide(Digest.layerWebCrypto));
