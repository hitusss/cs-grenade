import { useState } from "react";

import { editsAfterSave, type RoleEdits } from "./role-edits";

const noEdits: RoleEdits = {};

export function useRoleEdits() {
  const [editsByRole, setEditsByRole] = useState<
    Readonly<globalThis.Record<string, RoleEdits | undefined>>
  >({});
  const editsOf = (roleId: string) => editsByRole[roleId] ?? noEdits;
  const changeEdits = (roleId: string, change: (current: RoleEdits) => RoleEdits) =>
    setEditsByRole((current) => ({ ...current, [roleId]: change(current[roleId] ?? noEdits) }));
  const clearSaved = (roleId: string, saved: RoleEdits) =>
    changeEdits(roleId, (current) => editsAfterSave(current, saved));

  return { editsOf, changeEdits, clearSaved };
}
