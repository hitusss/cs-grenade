import type { ReactNode } from "react";

import { createRoot } from "react-dom/client";
import { afterEach } from "vite-plus/test";

export const createTestRoot = () => {
  const container = document.body.appendChild(document.createElement("div"));
  let root = createRoot(container);

  const unmount = () => {
    root.unmount();
    root = createRoot(container);
  };

  afterEach(unmount);

  return { container, render: (view: ReactNode) => root.render(view), unmount };
};
