import { Option } from "effect";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AcceptInvitePage } from "@/features/invites/accept-invite-page";
import { InRouter } from "./in-router";
import { createTestRoot } from "./test-root";

import "@/styles.css";

const root = createTestRoot();
const secret = "A".repeat(43);
const expired = () => Response.json({ expiresAt: 1 });

const openInvite = (previews: ReadonlyArray<() => Response>) => {
  const answerPreview = vi.fn<() => Response>();
  for (const preview of previews) {
    answerPreview.mockImplementationOnce(preview);
  }

  const fetchFromServer = window.fetch;
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const { url } = new globalThis.Request(input, init);
    if (url.includes("/api/auth/")) {
      return Response.json(null);
    }

    return url.includes("/api/invites/") ? answerPreview() : fetchFromServer(input, init);
  });
  root.render(
    <InRouter>
      <AcceptInvitePage secret={secret} error={Option.none()} />
    </InRouter>,
  );

  return answerPreview;
};

afterEach(() => {
  vi.restoreAllMocks();
});

test("an Invite that expires while its page is open is checked with the server again", async () => {
  const answerPreview = openInvite([
    expired,
    () => Response.json({ _tag: "InviteNotFound" }, { status: 404 }),
  ]);

  await expect
    .element(page.getByRole("heading", { name: "Could not verify this Invite" }))
    .toBeVisible();
  expect(answerPreview).toHaveBeenCalledTimes(2);
});

test("an Invite the server still accepts can be used when the device clock is wrong", async () => {
  const answerPreview = openInvite([expired, expired]);

  await expect.poll(() => answerPreview.mock.calls.length).toBe(2);
  await expect
    .element(page.getByRole("button", { name: "Accept Invite with Discord" }))
    .toBeVisible();
  await expect
    .element(page.getByText("Join with your Discord account. The Invite works once."))
    .toBeVisible();
});
