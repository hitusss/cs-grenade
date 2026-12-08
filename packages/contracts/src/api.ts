import * as HttpApi from "effect/http-api/HttpApi";

import { System } from "./system.ts";

export const ServerApi = HttpApi.make("CsGrenadeServer").add(System).prefix("/api");
