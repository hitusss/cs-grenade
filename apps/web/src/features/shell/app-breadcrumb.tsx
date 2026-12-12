import type { ComponentType } from "react";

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

/** How a route shows in the app's breadcrumb. */
export interface RouteBreadcrumb {
  /** A heading the page sits under that isn't a page of its own, such as Settings. */
  readonly group?: string;
  /** The page's name, or a component that renders it when it comes from data, such as a Map's. */
  readonly title: string | ComponentType;
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: RouteBreadcrumb;
  }
}

/**
 * The trail to the open page, from the routes it's in that name themselves. Pages above it
 * link back to themselves, and only the open page shows on small screens.
 */
export function AppBreadcrumb() {
  const crumbs = useMatches().flatMap((match) => {
    const breadcrumb = match.staticData.breadcrumb;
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
          const title = typeof crumb.title === "string" ? crumb.title : <crumb.title />;
          return (
            <Fragment key={crumb.key}>
              {index > 0 && <BreadcrumbSeparator className="hidden md:block" />}
              <BreadcrumbItem className={isPage ? "min-w-0" : "hidden shrink-0 md:inline-flex"}>
                {isPage ? (
                  <BreadcrumbPage className="flex min-w-0 items-center gap-2">
                    {title}
                  </BreadcrumbPage>
                ) : crumb.pathname === undefined ? (
                  <span>{title}</span>
                ) : (
                  <BreadcrumbLink render={<Link to={crumb.pathname} />}>{title}</BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
