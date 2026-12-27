import { Array, Deferred, Effect, Option, pipe } from "effect";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { resolveAccess } from "@cs-grenade/sync";

import { NewTactic, TacticDetails } from "@/features/tactics/tactics";
import { InRouter, routerPath } from "./in-router";

import "@/styles.css";

const mirage = { id: "mirage", name: "Mirage", radars: [] };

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
    maps: [] as unknown[],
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
  zero.maps = [mirage];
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
      "maps.list": zero.maps,
      "tactics.byId": shownTactic,
    };

    return [
      request.query.queryName in results ? results[request.query.queryName] : landingSpots,
      { type: "complete" },
    ];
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

test("a new Tactic saved after the Member leaves does not bring them back", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const confirmation = Deferred.makeUnsafe<{ type: string }>();
  mutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Effect.runPromise(Deferred.await(confirmation)),
  });

  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );
    const startPath = routerPath();
    await page.getByRole("textbox", { name: "Tactic name" }).fill("First round");
    await page.getByRole("combobox", { name: "Map" }).click();
    await page.getByRole("option", { name: "Mirage" }).click();
    await page.getByRole("button", { name: "Save Tactic" }).click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);

    root.render(<InRouter>Another page</InRouter>);
    await expect.element(page.getByText("Another page")).toBeVisible();
    await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(routerPath()).toBe(startPath);
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a Tactic deleted while it is edited keeps the draft and can be saved as a new Tactic", async () => {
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
        <TacticDetails tacticId={tactic.id} />
      </InRouter>,
    );
    await page.getByRole("button", { name: "Edit Tactic" }).click();
    const name = page.getByRole("textbox", { name: "Tactic name" });
    await name.fill("My name");

    zero.tactic = undefined;
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "This Tactic was deleted after you started editing it. Save your draft as a new Tactic to keep it.",
      );
    await expect.element(name).toHaveValue("My name");

    await page.getByRole("button", { name: "Save as new Tactic" }).click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Your Roles do not grant Permission to add Tactics. Check your Roles with the Owner before trying again.",
      );
    await expect.element(name).toHaveValue("My name");

    await page.getByRole("button", { name: "Save Tactic" }).click();
    await expect.poll(routerPath).toMatch(/^\/tactics\/(?!first$).+/);
    expect(mutate).toHaveBeenCalledTimes(2);
    expect(mutate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({ name: "My name", grenadeLineupIds: ["window"] }),
      }),
    );
    expect(mutate).not.toHaveBeenCalledWith(
      expect.objectContaining({ args: expect.objectContaining({ id: tactic.id }) }),
    );
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a draft whose Map was deleted too can be copied, and cancelling shows the Tactic is gone", async () => {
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

    zero.maps = [];
    zero.tactic = undefined;
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "This Tactic was deleted after you started editing it. Copy anything you want to keep, then cancel.",
      );
    await expect.element(name).toHaveValue("My name");
    await expect.element(page.getByRole("button", { name: "Save Tactic" })).toBeDisabled();

    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(page.getByRole("heading", { name: "Tactic not found" })).toBeVisible();
  } finally {
    root.unmount();
    container.remove();
  }
});

test("saving a Tactic without a name says what is missing and sends nothing", async () => {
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
    const save = page.getByRole("button", { name: "Save Tactic" });
    await name.fill(" ");
    await save.click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("The Tactic name is missing. Enter a name.");
    expect(mutate).not.toHaveBeenCalled();

    await name.fill("Second round");
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await save.click();
    await expect.poll(() => mutate.mock.calls.length).toBe(1);
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ args: expect.objectContaining({ name: "Second round" }) }),
    );
  } finally {
    root.unmount();
    container.remove();
  }
});

test("a new Tactic saved without a name says the name is missing", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    root.render(
      <InRouter>
        <NewTactic />
      </InRouter>,
    );
    await page.getByRole("combobox", { name: "Map" }).click();
    await page.getByRole("option", { name: "Mirage" }).click();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();

    await page.getByRole("button", { name: "Save Tactic" }).click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("The Tactic name is missing. Enter a name.");
    expect(mutate).not.toHaveBeenCalled();
  } finally {
    root.unmount();
    container.remove();
  }
});
