import type { Option } from "effect";

import { PencilIcon } from "lucide-react";

import { canChangeContent } from "@cs-grenade/sync";

import { ConfirmButton } from "@/components/confirmation";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";

export function TacticViewActions({
  name,
  createdById,
  isLoaded,
  onEdit,
  onDelete,
}: {
  name: string;
  createdById: Option.Option<string>;
  isLoaded: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const access = useAccess();
  const canEdit = canChangeContent(access, { content: "tactic", action: "update", createdById });
  const canDelete = canChangeContent(access, { content: "tactic", action: "delete", createdById });

  return (
    <>
      {canEdit && (
        <Button variant="outline" disabled={!isLoaded} onClick={onEdit}>
          <PencilIcon />
          Edit Tactic
        </Button>
      )}
      {canDelete && (
        <ConfirmButton
          title={`Delete ${name}?`}
          description="Its Drawings are deleted with it. Its Grenade Lineups stay. This can't be undone."
          action="Delete Tactic"
          onConfirm={onDelete}
        >
          Delete Tactic
        </ConfirmButton>
      )}
    </>
  );
}
