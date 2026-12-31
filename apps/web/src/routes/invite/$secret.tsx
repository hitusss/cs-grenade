import { createFileRoute } from "@tanstack/react-router";
import { Option, Schema } from "effect";

import { joinErrorOf } from "@/features/auth/join-error";
import { AcceptInvitePage } from "@/features/invites/accept-invite-page";
import { ignoredWhenInvalid } from "@/lib/ignored-when-invalid";

const InviteSearch = Schema.Struct({
  error: ignoredWhenInvalid(Schema.String),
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
      error={Option.map(Option.fromUndefinedOr(error), joinErrorOf)}
    />
  );
}
