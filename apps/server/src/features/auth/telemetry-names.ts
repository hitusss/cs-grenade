export const databaseOperations = { session: "Auth.userID" } as const;

export const operations = {
  ...databaseOperations,
  auth: "Auth.handle",
  signedInUser: "Auth.signedInUser",
} as const;

export const messages = {
  authError: "Authentication provider reported an error. Check the sign-in request trace.",
} as const;

export const metrics = { authSessions: "auth.session.lookups" } as const;
export const fields = { authSession: "auth.session" } as const;

export const failureMessages = {
  AuthError:
    "Server request failed because the session lookup failed. Check the authentication trace.",
  InvalidSessionUserId:
    "Server request failed because the session has an invalid user ID. Inspect the stored session.",
} as const;
