import * as Layer from "effect/Layer";

import { Database } from "@cs-grenade/db";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { MediaRecords } from "@/features/media/media-records";

export const RequestServices = Layer.mergeAll(
  Auth.layer,
  MemberAccess.layer,
  MediaRecords.layer,
).pipe(Layer.provideMerge(Database.layer));
