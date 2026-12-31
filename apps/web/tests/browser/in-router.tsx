import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createContext, use, type ReactNode } from "react";

const Shown = createContext<ReactNode>(null);

const router = createRouter({
  routeTree: createRootRoute({ component: () => use(Shown) }),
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
