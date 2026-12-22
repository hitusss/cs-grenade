import { Schema } from "effect";

export const roleRejections = {
  CannotCreateRole: { roleId: Schema.String },
  DuplicateRole: { roleId: Schema.String },
  CannotEditRole: { roleId: Schema.String },
  CannotReorderRoles: {},
  MissingRole: { roleId: Schema.String },
  RoleTooHighToEdit: { roleId: Schema.String },
  CannotChangePermissions: { roleId: Schema.String },
  CannotRenameEveryone: {},
  CannotDeleteRole: { roleId: Schema.String },
  CannotDeleteEveryone: {},
  RoleTooHighToDelete: { roleId: Schema.String },
  StaleRoles: {},
  RoleTooHighToMove: {},
};
