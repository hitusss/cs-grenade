export const databaseOperations = { access: "MemberAccess.load" } as const;

export const operations = { ...databaseOperations } as const;

export const failureMessages = {
  MemberAccessError:
    "Server request failed because Member access could not be loaded. Check the access lookup in the request trace.",
} as const;
