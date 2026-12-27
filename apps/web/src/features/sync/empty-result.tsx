import type { QueryResultDetails } from "@rocicorp/zero";
import type { ReactNode } from "react";

import { FailedState, LoadingState } from "@/components/content-state";
import { EmptyReason, emptyReasonOf } from "./empty-reason";

export function EmptyResult({
  details,
  loadingLabel,
  subject,
  children,
}: {
  details: QueryResultDetails;
  loadingLabel: string;
  subject: string;
  children: ReactNode;
}) {
  return EmptyReason.$match(emptyReasonOf(details), {
    Loading: () => <LoadingState label={loadingLabel} />,
    Missing: () => children,
    Failed: ({ retry }) => <FailedState subject={subject} onRetry={retry} />,
  });
}
