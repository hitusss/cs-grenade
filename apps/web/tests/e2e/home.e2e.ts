import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";
import { Array } from "effect";

import { sessionEndpoint, signedInSession } from "./session";

const appHeading = /^Maps$/;
const signInHeading = "Sign in to CS-Grenade";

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

const syncedDatabaseCount = async (page: Page) => {
  const databases = await page.evaluate(() => indexedDB.databases());

  return Array.countBy(
    databases,
    ({ name }) => name !== undefined && name.includes(signedInSession.user.id),
  );
};

test("signed-in visitors land on Maps, see service status and can sign out", async ({ page }) => {
  let signedIn = true;
  await page.route(sessionEndpoint, (route) =>
    route.fulfill({ json: signedIn ? signedInSession : null }),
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
  await expect(page.getByRole("menuitem")).toHaveText(["Profile", "Sign out"]);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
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
    "Could not check your session because the server didn't confirm it. Try again.",
  );
  await expect(page.getByRole("heading", { name: appHeading })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: signInHeading })).toHaveCount(0);

  await page.unroute(sessionEndpoint);
  await page.route(sessionEndpoint, (route) => route.fulfill({ json: null }));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
});
