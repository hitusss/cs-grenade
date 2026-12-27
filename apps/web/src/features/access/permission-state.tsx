import { LockKeyholeIcon } from "lucide-react";

import { ContentState, FailedState, LoadingState } from "@/components/content-state";
import { AccessCheck, useAccessCheck } from "./access-check";

export function PermissionState({ action }: { action: string }) {
  return AccessCheck.$match(useAccessCheck(), {
    Checking: () => <LoadingState label="Loading your Permissions…" />,
    Confirmed: () => (
      <ContentState
        icon={LockKeyholeIcon}
        title="Access restricted"
        hint={`You don’t have permission to ${action}. Ask the Owner to grant access, then try again.`}
      />
    ),
    Failed: ({ retry }) => <FailedState subject="your Permissions" onRetry={retry} />,
  });
}
