import type { ReactNode } from "react";

import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createContext, use } from "react";

const Shown = createContext<ReactNode>(null);

function ShownChildren() {
  return use(Shown);
}

const router = createRouter({
  routeTree: createRootRoute({ component: ShownChildren }),
  history: createMemoryHistory(),
});

export const goTo = (path: string) => router.history.push(path);

export const routerPath = () => router.state.location.pathname;

export function InRouter({ children }: { children: ReactNode }) {
  return (
    <Shown value={children}>
      <RouterProvider router={router} />
    </Shown>
  );
}
