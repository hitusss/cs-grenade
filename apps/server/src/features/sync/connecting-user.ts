import { Option, pipe, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";

const userHeader = "x-cs-grenade-user-id";

const decodeUserId = Schema.decodeUnknownOption(UserId);

export const setConnectingUser = (headers: Headers, userID: UserId) =>
  headers.set(userHeader, userID);

export const connectingUserOf = (request: globalThis.Request) =>
  pipe(Option.fromNullishOr(request.headers.get(userHeader)), Option.flatMap(decodeUserId));
