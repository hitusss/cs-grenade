import type { ReactNode } from "react";

import { Link, useMatches } from "@tanstack/react-router";
import { Array, Option, pipe } from "effect";
import { Fragment } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

interface RouteBreadcrumb {
  readonly group?: string;
  readonly title: ReactNode;
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    readonly breadcrumb?: RouteBreadcrumb;
  }
}

export function AppBreadcrumb() {
  const crumbs = pipe(
    useMatches(),
    Array.map(({ id, pathname, staticData }) =>
      pipe(
        staticData.breadcrumb,
        Option.fromNullishOr,
        Option.map((breadcrumb) => ({ id, pathname, breadcrumb })),
      ),
    ),
    Array.getSomes,
  );
  if (Array.isReadonlyArrayEmpty(crumbs)) {
    return null;
  }

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap text-sm">
        {Array.map(crumbs, ({ id, pathname, breadcrumb }, index) => {
          const isPage = index === crumbs.length - 1;

          return (
            <Fragment key={id}>
              {index > 0 && <BreadcrumbSeparator />}
              {breadcrumb.group !== undefined && (
                <>
                  <BreadcrumbItem className="hidden shrink-0 md:inline-flex">
                    <span>{breadcrumb.group}</span>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                </>
              )}
              <BreadcrumbItem className={isPage ? "min-w-0" : "shrink-0"}>
                {isPage ? (
                  <BreadcrumbPage className="flex min-w-0 items-center gap-2">
                    {breadcrumb.title}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link to={pathname} />}>
                    {breadcrumb.title}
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
