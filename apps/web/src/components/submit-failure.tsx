import { SubmitStatus } from "@/lib/submit-status";

export function SubmitFailure({ status }: { status: SubmitStatus }) {
  return (
    SubmitStatus.guards.Failed(status) && (
      <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
        {status.message}
      </p>
    )
  );
}
