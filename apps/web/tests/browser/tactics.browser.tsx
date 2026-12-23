import { Array, Deferred, Effect, Option, pipe } from "effect";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { preloadImage, preloadVideos } from "@/features/media/preload-media";
import { NewTactic, TacticDetails } from "@/features/tactics/tactics";
import { InRouter } from "./in-router";

import "@/styles.css";

const maps = [{ id: "mirage", name: "Mirage", radars: [] }];

const landingSpots = [
  {
    id: "mid",
    name: "Mid",
    grenadeLineups: Array.map(["Window", "Short"], (name) => ({
      id: name.toLowerCase(),
      name: `${name} smoke`,
      grenade: "smoke",
      side: "t",
      images: [{ mediaId: `${name}-aim` }, { mediaId: `${name}-throw` }],
      videoMediaId: `${name}-video`,
    })),
  },
];

const tactic = {
  id: "first",
  name: "First round",
  mapId: "mirage",
  side: "t",
  description: "",
  drawings: [],
  version: 1,
  links: [{ grenadeLineupId: "window" }],
};

vi.mock("@/features/media/preload-media", () => ({
  preloadImage: vi.fn(),
  preloadVideos: vi.fn(),
}));

vi.mock("@/features/media/save-data", () => ({
  savesData: () => false,
}));

const zero = vi.hoisted(() => {
  const listeners = new globalThis.Set<() => void>();
  let tactic: unknown;

  return {
    get tactic() {
      return tactic;
    },
    set tactic(next: unknown) {
      tactic = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
});

beforeEach(() => {
  zero.tactic = tactic;
  mutate.mockClear();
});

const mutate = vi.fn(() => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve({ type: "success" }),
}));

vi.mock("@rocicorp/zero/react", () => ({
  useZero: () => ({ mutate }),
  useQuery: (request: false | { query: { queryName: string } }) => {
    const shownTactic = useSyncExternalStore(zero.subscribe, () => zero.tactic);
    if (!request) {
      return [undefined, { type: "complete" }];
    }

    const results: globalThis.Record<string, unknown> = {
      "maps.list": maps,
      "tactics.byId": shownTactic,
    };

    return [results[request.query.queryName] ?? landingSpots, { type: "complete" }];
  },
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () => resolveAccess({ userID: "owner", ownerID: Option.some("owner"), roles: [] }),
}));

vi.mock("@/features/tactics/tactic-board", () => ({
  TacticBoard: ({ landingSpots }: { landingSpots: { name: string }[] }) => (
    <div>
      Radar:{" "}
      {pipe(
        landingSpots,
        Array.map((item) => item.name),
        Array.join(", "),
      )}
    </div>
  ),
}));

test("opening a Tactic preloads images and videos only for linked Grenade Lineups", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    root.render(
      <InRouter>
        <TacticDetails tacticId={tactic.id} />
      </InRouter>,
    );
    await expect
      .poll(() => vi.mocked(preloadImage).mock.calls)
      .toEqual([["Window-aim", "auto"], ["Window-throw"]]);
    expect(vi.mocked(preloadVideos).mock.lastCall).toEqual([["Window-video"]]);
  } finally {
    root.unmount();
    container.remove();
  }
});

test("creates a Tactic with a Map, Side and Grenade Lineup independent of Markdown", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );

    await page.getByRole("textbox", { name: "Tactic name" }).fill("First round");
    const save = page.getByRole("button", { name: "Save Tactic" });
    await expect.element(save).toBeDisabled();
    await page.getByRole("combobox", { name: "Map" }).click();
    await page.getByRole("option", { name: "Mirage" }).click();
    await page.getByRole("button", { name: "T", exact: true }).click();

    await page.getByRole("button", { name: "Add Grenade Lineup" }).click();
    await page.getByRole("searchbox").fill("window");
    await page.getByRole("button", { name: /Window smoke/ }).click();
    await expect.element(page.getByText("Radar: Mid")).toBeVisible();

    await save.click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({
          name: "First round",
          mapId: "mirage",
          side: "t",
          description: "",
          grenadeLineupIds: ["window"],
        }),
      }),
    );
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a refused save says why and lets the Member save again", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({
      type: "error",
      error: {
        type: "app",
        message: "",
        details: { _tag: "CannotCreateTactic", tacticId: "round" },
      },
    }),
  });

  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );

    await page.getByRole("textbox", { name: "Tactic name" }).fill("First round");
    await page.getByRole("combobox", { name: "Map" }).click();
    await page.getByRole("option", { name: "Mirage" }).click();
    const save = page.getByRole("button", { name: "Save Tactic" });
    await save.click();

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Your Roles do not grant Permission to add Tactics. Check your Roles with the Owner before trying again.",
      );
    await expect.element(save).toBeEnabled();
  } finally {
    root.unmount();
    container.remove();
  }
});

const staleTactic =
  "This Tactic changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.";

test("editing a Tactic warns as soon as someone else's change arrives and keeps the draft", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    root.render(
      <InRouter>
        <TacticDetails tacticId={tactic.id} />
      </InRouter>,
    );
    await page.getByRole("button", { name: "Edit Tactic" }).click();
    const name = page.getByRole("textbox", { name: "Tactic name" });
    await name.fill("My name");
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

    zero.tactic = { ...tactic, name: "Their name", version: 2 };
    await expect.element(page.getByRole("alert")).toHaveTextContent(staleTactic);
    await expect.element(name).toHaveValue("My name");
    await expect.element(page.getByRole("button", { name: "Save Tactic" })).toBeDisabled();

    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Edit Tactic" }).click();
    await expect.element(name).toHaveValue("Their name");
    await page.getByRole("button", { name: "Save Tactic" }).click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 2 }) }),
    );
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a Member's own Tactic save never warns while the server confirms it", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const confirmation = Deferred.makeUnsafe<{ type: string }>();
  mutate.mockImplementationOnce(() => {
    zero.tactic = { ...tactic, version: 2 };

    return {
      client: Promise.resolve({ type: "success" }),
      server: Effect.runPromise(Deferred.await(confirmation)),
    };
  });

  try {
    root.render(
      <InRouter>
        <TacticDetails tacticId={tactic.id} />
      </InRouter>,
    );
    await page.getByRole("button", { name: "Edit Tactic" }).click();
    await page.getByRole("button", { name: "Save Tactic" }).click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);
    await expect.element(page.getByRole("button", { name: "Save Tactic" })).toBeDisabled();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

    await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" }));
    await expect.element(page.getByRole("button", { name: "Edit Tactic" })).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a new Tactic asks for its name only after the name is left blank", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );

    const name = page.getByRole("textbox", { name: "Tactic name" });
    await expect.element(name).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

    await name.click();
    await page.getByRole("textbox", { name: "Tactic description" }).click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("The Tactic name is missing. Enter a name.");
    await expect.element(name).toHaveAttribute("aria-invalid", "true");

    await name.fill("First round");
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  } finally {
    root.unmount();
    container.remove();
  }
});
