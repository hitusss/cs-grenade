import type { QueryResultDetails } from "@rocicorp/zero";

import { LoadFailure } from "@/components/content-state";
import { EmptyReason, emptyReasonOf } from "./empty-reason";

export function QueryFailure({
  details,
  subject,
}: {
  details: QueryResultDetails;
  subject: string;
}) {
  const reason = emptyReasonOf(details);

  return (
    EmptyReason.$is("Failed")(reason) && <LoadFailure subject={subject} onRetry={reason.retry} />
  );
}
