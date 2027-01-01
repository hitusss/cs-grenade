export const databaseOperations = { findUsable: "InviteRepository.findUsable" } as const;

export const operations = { ...databaseOperations, preview: "Invites.preview" } as const;

export const failureMessages = {
  InviteLookupError:
    "Invite preview failed because the stored Invite could not be read. Inspect the Invite lookup in the request trace.",
} as const;
