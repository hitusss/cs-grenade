import { Deferred, Effect, Option } from "effect";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import {
  emptyGrenadeLineupFields,
  LandingSpotField,
} from "@/features/grenade-lineups/grenade-lineup-form";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { MediaChoice } from "@/features/media/media-choice";

import "@/styles.css";

const zero = vi.hoisted(() => {
  const listeners = new globalThis.Set<() => void>();
  let latest: { version: number } | undefined;

  return {
    get latest() {
      return latest;
    },
    set latest(next: { version: number } | undefined) {
      latest = next;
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

const mutate = vi.hoisted(() => vi.fn());

vi.mock("@rocicorp/zero/react", () => ({
  useQuery: (request: unknown) => {
    const latest = useSyncExternalStore(zero.subscribe, () => zero.latest);
    return [request === false ? undefined : latest, { type: "complete" }];
  },
  useZero: () => ({ mutate }),
}));

const fields = {
  ...emptyGrenadeLineupFields(defaultFilter),
  name: "Window smoke",
  landingSpot: Option.some(
    LandingSpotField.cases.Existing.make({
      id: "window",
      radarId: "main",
      name: "Window",
      x: 0.5,
      y: 0.5,
    }),
  ),
  throwPosition: Option.some({ radarId: RadarId.make("main"), x: 0.2, y: 0.8 }),
  media: {
    images: [
      MediaChoice.cases.Stored.make({
        mediaId: MediaId.make("00000000-0000-4000-8000-000000000001"),
      }),
    ],
    video: Option.none(),
  },
};

function Harness() {
  const editor = useGrenadeLineupEditor({
    radars: [],
    landingSpots: [],
    filter: defaultFilter,
    onSaved: () => {},
  });

  return (
    <>
      <button onClick={() => editor.edit("mid", { expectedVersion: 1, fields })}>Edit</button>
      {editor.dialog}
    </>
  );
}

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

beforeEach(async () => {
  mutate.mockReset();
  zero.latest = { version: 1 };
  root.render(<Harness />);
  await page.getByRole("button", { name: "Edit" }).click();
});

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const save = page.getByRole("button", { name: "Save changes" });
const alert = page.getByRole("alert");

test("warns as soon as someone else's change arrives and keeps what the Member typed", async () => {
  const name = page.getByLabelText("Name", { exact: true });
  await name.fill("My name");
  await expect.element(alert).not.toBeInTheDocument();

  zero.latest = { version: 2 };
  await expect
    .element(alert)
    .toHaveTextContent(
      "This Grenade Lineup changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
    );
  await expect.element(name).toHaveValue("My name");
  await expect.element(save).toBeDisabled();
});

test("warns when the Grenade Lineup is deleted while it is being edited", async () => {
  zero.latest = undefined;
  await expect
    .element(alert)
    .toHaveTextContent(
      "That Grenade Lineup no longer exists. Refresh the list and choose an existing Grenade Lineup.",
    );
  await expect.element(save).toBeDisabled();
});

test("a Member's own save never warns while the server confirms it", async () => {
  const confirmation = Deferred.makeUnsafe<{ type: string }>();
  mutate.mockImplementationOnce(() => {
    zero.latest = { version: 2 };

    return {
      client: Promise.resolve({ type: "success" }),
      server: Effect.runPromise(Deferred.await(confirmation)),
    };
  });

  await save.click();
  await expect.poll(() => mutate.mock.calls.length).toBe(1);
  expect(mutate).toHaveBeenCalledWith(
    expect.objectContaining({ args: expect.objectContaining({ expectedVersion: 1 }) }),
  );
  await expect.element(page.getByRole("button", { name: "Saving…" })).toBeVisible();
  await expect.element(alert).not.toBeInTheDocument();

  await Effect.runPromise(Deferred.succeed(confirmation, { type: "success" }));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});
