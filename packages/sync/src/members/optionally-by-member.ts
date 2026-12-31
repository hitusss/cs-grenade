import { Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";

export const OptionallyByMember = Schema.Struct({ memberId: Schema.optionalKey(UserId) });
