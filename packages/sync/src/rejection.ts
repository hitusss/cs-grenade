import { Schema } from "effect";

import { grenadeLineupRejections } from "./grenade-lineups/rejections.ts";
import { inviteRejections } from "./invites/rejections.ts";
import { mapRejections } from "./maps/rejections.ts";
import { mediaRejections } from "./media/rejections.ts";
import { memberRejections } from "./members/rejections.ts";
import { ownershipRejections } from "./ownership/rejections.ts";
import { roleRejections } from "./roles/rejections.ts";
import { tacticRejections } from "./tactics/rejections.ts";

export const Rejection = Schema.TaggedUnion({
  ...grenadeLineupRejections,
  ...inviteRejections,
  ...roleRejections,
  ...mapRejections,
  ...tacticRejections,
  ...memberRejections,
  ...ownershipRejections,
  ...mediaRejections,
});
export type Rejection = typeof Rejection.Type;
