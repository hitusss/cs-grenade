import { expect, test, type Page } from "@playwright/test";

const appHeading = /^Maps$/;
const signInHeading = "Sign in to CS-Grenade";
const sessionEndpoint = "**/api/auth/get-session";

const user = {
  id: "user-1",
  name: "Alex Example",
  email: "alex@example.com",
  emailVerified: true,
  image: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const session = {
  id: "session-1",
  userId: user.id,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "2099-01-08T00:00:00.000Z",
};

test("signed-out visitors can start Discord sign-in without seeing the app", async ({ page }) => {
  await page.route(sessionEndpoint, async (route) => {
    await expect(page.getByRole("status")).toHaveText("Checking your session…");
    await expect(page.getByRole("heading", { name: appHeading })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: signInHeading })).toHaveCount(0);
    await route.fulfill({ json: null });
  });
  await page.route("**/api/auth/sign-in/social", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toMatchObject({
      provider: "discord",
      callbackURL: "/",
      errorCallbackURL: "/?signIn=failed",
    });
    await route.fulfill({ json: { url: "https://discord.com/oauth2/authorize", redirect: true } });
  });
  await page.route("https://discord.com/oauth2/authorize", (route) =>
    route.fulfill({ body: "Discord authorization", contentType: "text/plain" }),
  );

  const sessionChecked = page.waitForResponse(sessionEndpoint);
  await page.goto("/");
  await sessionChecked;
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
  await expect(page.getByRole("heading", { name: appHeading })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with Discord" }).click();
  await expect(page).toHaveURL("https://discord.com/oauth2/authorize");
});

const syncedDatabaseCount = (page: Page) =>
  page.evaluate(async (userID) => {
    const databases = await indexedDB.databases();

    return databases.filter(({ name }) => name?.includes(userID)).length;
  }, user.id);

test("signed-in visitors land on Maps, see service status and can log out", async ({ page }) => {
  let signedIn = true;
  await page.route(sessionEndpoint, (route) =>
    route.fulfill({ json: signedIn ? { user, session } : null }),
  );
  await page.route("**/api/auth/sign-out", (route) => {
    expect(route.request().method()).toBe("POST");
    signedIn = false;

    return route.fulfill({ json: { success: true } });
  });
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok" } }));

  await page.goto("/");
  await expect(page).toHaveURL(/\/maps$/);
  await expect(page.getByRole("heading", { name: appHeading })).toBeVisible();
  await expect(page.getByLabel("API status: ok", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/^Sync status: /)).toBeVisible();
  await expect(page.getByRole("heading", { name: signInHeading })).toHaveCount(0);
  await expect.poll(() => syncedDatabaseCount(page)).toBeGreaterThan(0);

  await page.getByRole("button", { name: /Alex Example/ }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Profile", "Log out"]);
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
  await expect(page.getByRole("heading", { name: appHeading })).toHaveCount(0);
  await expect.poll(() => syncedDatabaseCount(page)).toBe(0);
});

test("a failed session check can be retried", async ({ page }) => {
  await page.route(sessionEndpoint, (route) =>
    route.fulfill({ status: 503, json: { message: "Service unavailable" } }),
  );

  const sessionChecked = page.waitForResponse(sessionEndpoint);
  await page.goto("/");
  await sessionChecked;
  await expect(page.getByRole("alert")).toHaveText(
    "Could not check your session. Please try again.",
  );
  await expect(page.getByRole("heading", { name: appHeading })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: signInHeading })).toHaveCount(0);

  await page.unroute(sessionEndpoint);
  await page.route(sessionEndpoint, (route) => route.fulfill({ json: null }));
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
});
