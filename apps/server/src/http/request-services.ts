import * as Layer from "effect/Layer";

import { Database } from "@cs-grenade/db";

import { Auth } from "../features/auth/auth.ts";

export const RequestServices = Auth.layer.pipe(Layer.provideMerge(Database.layer));
