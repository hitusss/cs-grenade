import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, test } from "vite-plus/test";

import { MarkdownView, preloadMarkdownView } from "@/components/markdown/markdown";

test("a preloaded Markdown viewer renders the first description without suspending", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await preloadMarkdownView();
    flushSync(() => root.render(<MarkdownView markdown="**Aim**" />));
    expect(container.textContent).toBe("Aim");
  } finally {
    root.unmount();
    container.remove();
  }
});
