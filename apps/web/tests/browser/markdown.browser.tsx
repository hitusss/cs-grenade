import { createRoot } from "react-dom/client";
import { expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { MarkdownEditor, MarkdownView } from "@/components/markdown/markdown";
import { grenadeLineupLinks } from "@/features/grenade-lineups/mention";

test("@ mentions round-trip through Markdown and open by id", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  let markdown = "";
  let ids: string[] = [];
  let opened = "";
  const mentions = {
    links: grenadeLineupLinks,
    options: [{ id: "mid", name: "Window smoke", detail: "Mid" }],
    onChange: (next: string[]) => {
      ids = next;
    },
    onOpen: (id: string) => {
      opened = id;
    },
  };

  try {
    root.render(
      <MarkdownEditor
        label="Description"
        defaultValue=""
        placeholder="Round"
        mentions={mentions}
        onChange={(value) => {
          markdown = value;
        }}
      />,
    );

    await page.getByRole("textbox").click();
    await userEvent.keyboard("@wind");
    await page.getByRole("option").click();
    await expect.poll(() => ids).toEqual(["mid"]);
    expect(markdown).toContain("[@Window smoke](#grenade-lineup-mid)");

    ids = [];
    root.render(<MarkdownView markdown={`${markdown} ${markdown}`} mentions={mentions} />);
    await expect.poll(() => ids).toEqual(["mid"]);

    await page.getByRole("link").first().click();
    expect(opened).toBe("mid");
  } finally {
    root.unmount();
    container.remove();
  }
});
