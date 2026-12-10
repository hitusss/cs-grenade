import * as HttpApi from "effect/http-api/HttpApi";

import { Invites } from "./invites.ts";
import { Ownership } from "./ownership.ts";
import { System } from "./system.ts";

export const ServerApi = HttpApi.make("CsGrenadeServer")
  .add(System)
  .add(Ownership)
  .add(Invites)
  .prefix("/api");
