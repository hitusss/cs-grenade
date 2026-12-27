import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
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

describe("a description", () => {
  const container = document.createElement("div");
  let root: Root;

  beforeEach(() => {
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    root.unmount();
    container.remove();
  });

  test("keeps the levels of a nested list", async () => {
    root.render(<MarkdownView markdown={"- Execute\n    - Smoke\n        - Window"} />);
    await expect.element(page.getByText("Window")).toBeVisible();
    expect(page.getByRole("list").all()).toHaveLength(3);
  });

  test("with an extremely indented list can still be read and opened for editing", async () => {
    for (const indentation of ["\t", " "]) {
      const markdown = `Plan\n${indentation.repeat(19_000)}- Smoke`;

      root.render(<MarkdownView markdown={markdown} />);
      await expect.element(page.getByText("Smoke")).toBeVisible();
      expect(container.textContent).toBe("PlanSmoke");

      root.render(
        <MarkdownEditor
          label="Description"
          defaultValue={markdown}
          placeholder="Round"
          onChange={() => {}}
        />,
      );
      await expect.element(page.getByRole("textbox")).toHaveTextContent("PlanSmoke");
    }
  });

  test("that can't be formatted is shown as plain text until it changes", async () => {
    const failingMentions = {
      links: grenadeLineupLinks,
      options: [],
      onChange: () => {
        throw new Error("formatting failed");
      },
      onOpen: () => {},
    };

    root.render(<MarkdownView markdown="**Rush** B" mentions={failingMentions} />);
    await expect.element(page.getByText("**Rush** B")).toBeVisible();

    root.render(<MarkdownView markdown="**Hold** A" />);
    await expect.element(page.getByText("Hold", { exact: true })).toBeVisible();
    expect(container.textContent).toBe("Hold A");
  });
});
