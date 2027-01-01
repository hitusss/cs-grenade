export const databaseOperations = { session: "Auth.userId" } as const;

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
  AdmissionPersistenceError:
    "Server request failed because Owner or Invite data could not be read. Inspect the Admission or Invites operation in the request trace.",
  AuthError:
    "Server request failed because the session could not be read. Inspect the session lookup in the request trace.",
} as const;
