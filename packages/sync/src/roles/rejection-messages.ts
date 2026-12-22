import type { RejectionMessages } from "../rejection-message.ts";

export const roleRejectionMessages = {
  CannotCreateRole: () => "You can't create Roles. Ask the Owner to review your Permissions.",
  DuplicateRole: () =>
    "A Role with this ID already exists. Check Roles for the saved Role before trying again.",
  CannotEditRole: () => "You can't edit Roles. Ask the Owner to review your Permissions.",
  CannotReorderRoles: () => "You can't reorder Roles. Ask the Owner to review your Permissions.",
  MissingRole: () => "That Role no longer exists. Refresh the list and choose an existing Role.",
  RoleTooHighToEdit: () =>
    "You can only edit Roles below your highest Role. Choose a lower Role and try again.",
  CannotChangePermissions: () =>
    "You can only change Permissions you have yourself. Leave the other Permissions unchanged and try again.",
  CannotRenameEveryone: () =>
    "@everyone can't be renamed or recolored. Choose a different Role to rename or recolor.",
  CannotDeleteRole: () => "You can't delete Roles. Ask the Owner to review your Permissions.",
  CannotDeleteEveryone: () => "@everyone can't be deleted. Choose a different Role to delete.",
  RoleTooHighToDelete: () =>
    "You can only delete Roles below your highest Role. Choose a lower Role and try again.",
  StaleRoles: () => "The Role order changed. Refresh the Roles and try again.",
  RoleTooHighToMove: () =>
    "You can only move Roles below your highest Role. Choose a lower Role and try again.",
} satisfies Partial<RejectionMessages>;
