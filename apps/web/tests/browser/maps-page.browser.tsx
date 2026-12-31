import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { MapsPage } from "@/features/maps/maps-page";
import { failedQuery, zero } from "./fake-zero";
import { InRouter } from "./in-router";
import { mediaId } from "./media-id";
import { accessResults, AsOwner } from "./viewer";

import "@/styles.css";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createRoot(document.body.appendChild(document.createElement("div")));

afterEach(() => root.unmount());

test("Grenade Lineup counts that fail to load say so and can be tried again", async () => {
  const retry = vi.fn();
  zero.show({
    ...accessResults({ ownerId: "owner" }),
    "maps.list": [{ id: "nuke", name: "Nuke", logoMediaId: mediaId(1), radars: [] }],
    "grenadeLineups.countsByThrowRadar": undefined,
    "grenadeLineups.list": [],
  });
  zero.setDetails({
    "grenadeLineups.countsByThrowRadar": failedQuery(),
    "grenadeLineups.list": failedQuery(retry),
  });
  root.render(
    <InRouter>
      <AsOwner>
        <MapsPage />
      </AsOwner>
    </InRouter>,
  );

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Could not load Grenade Lineup counts because the server could not answer the request. Try again.",
    );
  await page.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
});
