export const databaseOperations = { invite: "InviteRepository.findUsable" } as const;

export const operations = { ...databaseOperations, preview: "Invites.preview" } as const;

export const failureMessages = {
  InviteLookupError:
    "Invite preview failed because the database lookup failed. Inspect the Invite lookup in the request trace.",
  InvalidInvitePreview:
    "Invite preview failed because the stored data did not match the preview format. Inspect the Invite record.",
} as const;
