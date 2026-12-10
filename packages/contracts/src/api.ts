import * as HttpApi from "effect/http-api/HttpApi";

import { Invites } from "./invites.ts";
import { Media } from "./media.ts";
import { Ownership } from "./ownership.ts";
import { System } from "./system.ts";

export const ServerApi = HttpApi.make("CsGrenadeServer")
  .add(System)
  .add(Ownership)
  .add(Invites)
  .add(Media)
  .prefix("/api");
