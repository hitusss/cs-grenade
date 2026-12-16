import { Link, useMatches } from "@tanstack/react-router";
import { Fragment } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { MapBreadcrumb } from "@/features/maps/map-breadcrumb";
import { MemberBreadcrumb } from "@/features/members/member-breadcrumb";
import { TacticBreadcrumb } from "@/features/tactics/tactic-breadcrumb";

export interface RouteBreadcrumb {
  readonly group?: string;
  readonly title: string;
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: RouteBreadcrumb;
  }
}

export function AppBreadcrumb() {
  const crumbs = useMatches().flatMap((match) => {
    const breadcrumb =
      match.routeId === "/_app/maps/$mapId"
        ? { title: <MapBreadcrumb mapId={match.params.mapId} />, group: undefined }
        : match.routeId === "/_app/members/$memberId"
          ? { title: <MemberBreadcrumb memberId={match.params.memberId} />, group: "Members" }
          : match.routeId === "/_app/tactics/$tacticId"
            ? { title: <TacticBreadcrumb tacticId={match.params.tacticId} />, group: undefined }
            : match.staticData.breadcrumb;
    if (breadcrumb === undefined) return [];
    return [
      ...(breadcrumb.group === undefined
        ? []
        : [{ key: `${match.id}#group`, title: breadcrumb.group, pathname: undefined }]),
      { key: match.id, title: breadcrumb.title, pathname: match.pathname },
    ];
  });

  if (crumbs.length === 0) return null;

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap text-sm">
        {crumbs.map((crumb, index) => {
          const isPage = index === crumbs.length - 1;
          return (
            <Fragment key={crumb.key}>
              {index > 0 && (
                <BreadcrumbSeparator
                  className={crumbs[index - 1]?.pathname ? undefined : "hidden md:block"}
                />
              )}
              <BreadcrumbItem
                className={
                  isPage
                    ? "min-w-0"
                    : crumb.pathname
                      ? "shrink-0"
                      : "hidden shrink-0 md:inline-flex"
                }
              >
                {isPage ? (
                  <BreadcrumbPage className="flex min-w-0 items-center gap-2">
                    {crumb.title}
                  </BreadcrumbPage>
                ) : crumb.pathname === undefined ? (
                  <span>{crumb.title}</span>
                ) : (
                  <BreadcrumbLink render={<Link to={crumb.pathname} />}>
                    {crumb.title}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
