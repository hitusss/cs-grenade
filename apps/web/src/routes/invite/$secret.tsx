import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

import { joinErrorFromCode } from "@/features/auth/join-error";
import { AcceptInvitePage } from "@/features/invites/accept-invite-page";

const InviteSearch = Schema.Struct({
  error: Schema.optional(Schema.String),
});

export const Route = createFileRoute("/invite/$secret")({
  validateSearch: Schema.toStandardSchemaV1(InviteSearch),
  head: () => ({ meta: [{ name: "referrer", content: "no-referrer" }] }),
  component: Invite,
});

function Invite() {
  const { secret } = Route.useParams();
  const { error } = Route.useSearch();

  return (
    <AcceptInvitePage
      secret={secret}
      error={error === undefined ? undefined : joinErrorFromCode(error)}
    />
  );
}
