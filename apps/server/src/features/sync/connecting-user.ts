import { Option, pipe, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";

const userHeader = "x-cs-grenade-user-id";

const decodeUserId = Schema.decodeUnknownOption(UserId);

export const setConnectingUser = (headers: Headers, userId: UserId) =>
  headers.set(userHeader, userId);

export const connectingUserOf = (request: globalThis.Request) =>
  pipe(Option.fromNullishOr(request.headers.get(userHeader)), Option.flatMap(decodeUserId));
