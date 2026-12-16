import { createFileRoute } from "@tanstack/react-router";

import { MemberProfilePage } from "@/features/members/member-profile-page";

export const Route = createFileRoute("/_app/members/$memberId")({
  component: MemberProfileRoute,
});

function MemberProfileRoute() {
  const { memberId } = Route.useParams();
  return <MemberProfilePage key={memberId} memberId={memberId} />;
}
