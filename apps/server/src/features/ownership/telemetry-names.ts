export const databaseOperations = { setup: "Ownership.setupStatus" } as const;

export const operations = { ...databaseOperations } as const;

export const failureMessages = {
  SetupStatusError:
    "Setup status could not be determined because the database lookup failed. Inspect the Setup lookup in the request trace.",
} as const;
