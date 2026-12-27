import { createAuthMiddleware } from "better-auth/api";
import { parseSetCookieHeader } from "better-auth/cookies";

export const clearCacheOnSessionEnd = createAuthMiddleware(async (ctx) => {
  const { responseHeaders, authCookies } = ctx.context;
  const cookies = parseSetCookieHeader(responseHeaders?.get("set-cookie") ?? "");
  const sessionCookie = cookies.get(authCookies.sessionToken.name);
  const sessionEnded = sessionCookie?.["max-age"] === 0;

  if (sessionEnded) {
    ctx.setHeader("clear-site-data", '"cache"');
  }
});
