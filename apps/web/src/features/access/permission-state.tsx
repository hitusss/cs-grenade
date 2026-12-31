import { LockKeyholeIcon } from "lucide-react";

import { ContentState, FailedState, LoadingState } from "@/components/content-state";
import { AccessCheck, useAccessCheck } from "./use-access-check";

export function PermissionState({ action }: { action: string }) {
  return AccessCheck.$match(useAccessCheck(), {
    Checking: () => <LoadingState label="Loading your Permissions…" />,
    Confirmed: () => (
      <ContentState
        icon={LockKeyholeIcon}
        title="Access restricted"
        hint={`You can't ${action}. Ask the Owner to review your Permissions.`}
      />
    ),
    Failed: ({ retry }) => <FailedState subject="your Permissions" onRetry={retry} />,
  });
}
