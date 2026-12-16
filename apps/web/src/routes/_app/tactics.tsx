import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/tactics")({
  staticData: { breadcrumb: { title: "Tactics" } },
  component: Outlet,
});
