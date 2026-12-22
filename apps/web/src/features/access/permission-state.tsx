import { LockKeyholeIcon } from "lucide-react";

import { ContentState } from "@/components/content-state";

export function PermissionState({ action }: { action: string }) {
  return (
    <ContentState
      icon={LockKeyholeIcon}
      title="Access restricted"
      hint={`You don’t have permission to ${action}. Ask the Owner to grant access, then try again.`}
    />
  );
}
