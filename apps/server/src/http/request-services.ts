import * as Layer from "effect/Layer";

import { Database } from "@cs-grenade/db";

import { MemberAccess } from "../features/access/member-access.ts";
import { Auth } from "../features/auth/auth.ts";
import { MediaRecords } from "../features/media/media-records.ts";

export const RequestServices = Layer.mergeAll(
  Auth.layer,
  MemberAccess.layer,
  MediaRecords.layer,
).pipe(Layer.provideMerge(Database.layer));
