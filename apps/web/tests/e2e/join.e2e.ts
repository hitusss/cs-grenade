import { expect, test, type Page } from "@playwright/test";

const sessionEndpoint = "**/api/auth/get-session";
const inviteId = "AbCdEfGhIjKlMnOpQrStUv";
const discordUrl = "https://discord.com/oauth2/authorize";

const signedOut = (page: Page) =>
  page.route(sessionEndpoint, (route) => route.fulfill({ json: null }));

const signedIn = (page: Page) =>
  page.route(sessionEndpoint, (route) =>
    route.fulfill({
      json: {
        user: {
          id: "user-1",
          name: "Alex Example",
          email: "alex@example.com",
          emailVerified: true,
          image: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        session: {
          id: "session-1",
          userId: "user-1",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          expiresAt: "2099-01-08T00:00:00.000Z",
        },
      },
    }),
  );

const captureSignIn = async (page: Page) => {
  let resolveBody: (body: unknown) => void = () => {};
  const body = new Promise<unknown>((resolve) => (resolveBody = resolve));
  await page.route("**/api/auth/sign-in/social", async (route) => {
    resolveBody(route.request().postDataJSON());
    await route.fulfill({ json: { url: discordUrl, redirect: true } });
  });
  await page.route(discordUrl, (route) =>
    route.fulfill({ body: "Discord authorization", contentType: "text/plain" }),
  );

  return { body };
};

test.describe("Invite page", () => {
  test("a valid Invite asks Discord for a new account carrying the Invite", async ({ page }) => {
    await signedOut(page);
    const inviteEndpoint = `**/api/invites/${inviteId}`;
    await page.route(inviteEndpoint, async (route) => {
      await expect(page.getByRole("status")).toHaveText("Checking your Invite…");
      await route.fulfill({ json: { expiresAt: null } });
    });
    const signIn = await captureSignIn(page);

    const inviteChecked = page.waitForResponse(inviteEndpoint);
    await page.goto(`/invite/${inviteId}`);
    await inviteChecked;
    await expect(page.getByRole("heading", { name: "You’re invited to CS-Grenade" })).toBeVisible();
    await page.getByRole("button", { name: "Accept Invite with Discord" }).click();

    expect(await signIn.body).toMatchObject({
      provider: "discord",
      callbackURL: "/",
      errorCallbackURL: `/invite/${inviteId}`,
      requestSignUp: true,
      additionalData: { admission: { kind: "invite", inviteId } },
    });
    await expect(page).toHaveURL(discordUrl);
  });

  test("a used, revoked or expired Invite can't be accepted", async ({ page }) => {
    await signedOut(page);
    await page.route(`**/api/invites/${inviteId}`, (route) =>
      route.fulfill({ status: 404, json: { _tag: "InviteNotFound" } }),
    );

    await page.goto(`/invite/${inviteId}`);
    await expect(page.getByRole("heading", { name: "Could not verify this Invite" })).toBeVisible();
    await expect(page.getByText(/expired, been revoked or already been used/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Accept Invite/ })).toHaveCount(0);
  });

  test("a service outage does not imply the Invite is invalid", async ({ page }) => {
    await signedOut(page);
    await page.route(`**/api/invites/${inviteId}`, (route) => route.fulfill({ status: 503 }));
    await page.goto(`/invite/${inviteId}`);
    await expect(
      page.getByText("The Invite service is unavailable. Reload the page later."),
    ).toBeVisible();
  });

  test("a refused signup explains why", async ({ page }) => {
    await signedOut(page);
    await page.route(`**/api/invites/${inviteId}`, (route) =>
      route.fulfill({ json: { expiresAt: Date.UTC(2099, 0, 8) } }),
    );

    await page.goto(`/invite/${inviteId}?error=INVITE_INVALID`);
    await expect(page.getByRole("alert")).toHaveText(
      "This Invite is invalid. It may have expired, been revoked or already been used. Try again with a new Invite link from a Member.",
    );
  });

  test("a denied Discord authorization explains how to retry", async ({ page }) => {
    await signedOut(page);
    await page.route(`**/api/invites/${inviteId}`, (route) =>
      route.fulfill({ json: { expiresAt: null } }),
    );

    await page.goto(`/invite/${inviteId}?error=access_denied`);
    await expect(page.getByRole("alert")).toHaveText(
      "Could not join because Discord access was not granted. Try again and authorize CS-Grenade in Discord.",
    );
  });

  test("an unknown callback code is not shown to the visitor", async ({ page }) => {
    await signedOut(page);
    await page.route(`**/api/invites/${inviteId}`, (route) =>
      route.fulfill({ json: { expiresAt: null } }),
    );
    await page.goto(`/invite/${inviteId}?error=unknown_provider_error`);
    await expect(page.getByRole("alert")).toHaveText(
      "Could not join with Discord. Please try again.",
    );
  });

  test("signed-in Members are told they already joined", async ({ page }) => {
    await signedIn(page);
    await page.route(`**/api/invites/${inviteId}`, (route) =>
      route.fulfill({ json: { expiresAt: null } }),
    );

    await page.goto(`/invite/${inviteId}`);
    await expect(page.getByRole("heading", { name: "You’re already a Member" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open CS-Grenade" })).toBeVisible();
  });
});

test.describe("Setup page", () => {
  test("the setup link makes its holder the Owner", async ({ page }) => {
    await signedOut(page);
    await page.route("**/api/setup", (route) => route.fulfill({ json: { claimed: false } }));
    const signIn = await captureSignIn(page);

    await page.goto("/setup?token=setup-secret");
    await page.getByRole("button", { name: "Become the Owner with Discord" }).click();

    expect(await signIn.body).toMatchObject({
      provider: "discord",
      requestSignUp: true,
      additionalData: { admission: { kind: "setup", token: "setup-secret" } },
    });
  });

  test("a rejected Setup link points to the original deployment link", async ({ page }) => {
    await signedOut(page);
    await page.route("**/api/setup", (route) => route.fulfill({ json: { claimed: false } }));
    await page.goto("/setup?token=wrong&error=SETUP_TOKEN_INVALID");
    await expect(page.getByRole("alert")).toHaveText(
      "Setup could not continue because the Setup link is invalid. Try again with the link printed when CS-Grenade was deployed.",
    );
  });

  test("once claimed, setup only points to sign-in", async ({ page }) => {
    await signedOut(page);
    await page.route("**/api/setup", (route) => route.fulfill({ json: { claimed: true } }));

    await page.goto("/setup?token=setup-secret");
    await expect(page.getByRole("heading", { name: "CS-Grenade is set up" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Become the Owner/ })).toHaveCount(0);
    await page.getByRole("link", { name: "Go to sign in" }).click();
    await expect(page.getByRole("heading", { name: "Sign in to CS-Grenade" })).toBeVisible();
  });
});
