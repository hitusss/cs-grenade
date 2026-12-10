import * as Layer from "effect/Layer";

import { Database } from "@cs-grenade/db";

import { MemberAccess } from "../features/access/member-access.ts";
import { Auth } from "../features/auth/auth.ts";

export const RequestServices = Layer.mergeAll(Auth.layer, MemberAccess.layer).pipe(
  Layer.provideMerge(Database.layer),
);
