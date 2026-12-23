import { Zero } from "@rocicorp/zero";
import { Array } from "effect";
import { SecureRandom } from "effect/crypto";
import { expect, test } from "vite-plus/test";

import { MapId, RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";
import { mutators, queries, schema, type SyncContext } from "@cs-grenade/sync";

function openClient(storageKey: string) {
  const context: SyncContext = { location: "client", userID: "profile" };
  return new Zero<typeof schema, undefined, SyncContext>({
    schema,
    mutators,
    context,
    userID: context.userID,
    cacheURL: null,
    storageKey,
    kvStore: "idb",
    logSink: {
      log(level, _context, ...args) {
        // Closing an offline client rejects all outstanding server acknowledgements.
        if (
          Array.some(
            args,
            (arg) => arg instanceof Error && "kind" in arg && arg.kind === "ClientClosed",
          )
        ) {
          return;
        }

        if (level === "error") {
          console.error(...args);
        }
      },
    },
  });
}

const createMap = (index: number) =>
  mutators.maps.create({
    id: MapId.make(`map-${index}`),
    name: `Map ${index}`,
    logoMediaId: MediaId.make(SecureRandom.uuidV4Unsafe()),
    radars: [
      {
        id: RadarId.make(`radar-${index}`),
        name: "Upper",
        imageMediaId: MediaId.make(SecureRandom.uuidV4Unsafe()),
      },
    ],
  });

test("Zero materializes Maps with Radars, updates the live view and recovers offline from IndexedDB", async () => {
  const key = SecureRandom.uuidV4Unsafe();
  const zero = openClient(key);
  const count = 32;
  const id = MapId.make("map-0");
  const query = queries.maps.list();
  try {
    for (let index = 0; index < count; index++) {
      expect((await zero.mutate(createMap(index)).client).type).toBe("success");
    }
    const start = performance.now();
    const view = zero.materialize(query);
    try {
      const initial = view.data;
      const initialMs = performance.now() - start;
      expect(initial).toHaveLength(count);
      expect(initial[0]).toMatchObject({ id, name: "Map 0", radars: [{ name: "Upper" }] });
      const update = performance.now();
      const result = await zero.mutate(
        mutators.maps.update({ id, expectedVersion: 1, name: "Updated" }),
      ).client;
      const updated = view.data;
      const incrementalMs = performance.now() - update;
      expect(result.type).toBe("success");
      expect(updated).toHaveLength(count);
      expect(updated[count - 1]).toMatchObject({
        id,
        name: "Updated",
        radars: [{ name: "Upper" }],
      });
      console.info("Zero local profile (ms)", { count, initialMs, incrementalMs });
    } finally {
      view.destroy();
    }
    // Zero persists on idle, not on close. A second client verifies the write is durable.
    const reader = openClient(key);
    const replica = reader.materialize(query);
    try {
      await expect.poll(() => replica.data[count - 1]?.name, { timeout: 8000 }).toBe("Updated");
    } finally {
      replica.destroy();
      await reader.close();
    }
    await zero.close();
    const restart = performance.now();
    const reopened = openClient(key);
    const restored = reopened.materialize(query);
    try {
      let recoveryMs: number | undefined;
      restored.addListener((data) => {
        if (data.length === count) {
          recoveryMs ??= performance.now() - restart;
        }
      });
      await expect.poll(() => recoveryMs).toBeDefined();
      const recovered = restored.data;
      expect(recovered).toHaveLength(count);
      expect(recovered[count - 1]).toMatchObject({
        id,
        name: "Updated",
        radars: [{ name: "Upper" }],
      });
      console.info("Zero offline profile (ms)", { count, recoveryMs });
    } finally {
      restored.destroy();
      await reopened.close();
    }
  } finally {
    if (!zero.closed) {
      await zero.close();
    }
    indexedDB.deleteDatabase(zero.idbName);
  }
}, 15000);
