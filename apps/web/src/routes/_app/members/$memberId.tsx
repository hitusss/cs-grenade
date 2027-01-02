import { createFileRoute } from "@tanstack/react-router";

import { MemberBreadcrumb } from "@/features/members/member-breadcrumb";
import { MemberProfilePage } from "@/features/members/member-profile-page";

export const Route = createFileRoute("/_app/members/$memberId")({
  staticData: { breadcrumb: { group: "Members", title: <RouteBreadcrumb /> } },
  component: MemberProfileRoute,
});

function MemberProfileRoute() {
  const { memberId } = Route.useParams();

  return <MemberProfilePage key={memberId} memberId={memberId} />;
}

function RouteBreadcrumb() {
  const { memberId } = Route.useParams();

  return <MemberBreadcrumb memberId={memberId} />;
}
