import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { drizzle } from "drizzle-orm/pglite";
import { Array, DateTime, Effect, Layer, Metric, pipe } from "effect";

import { InviteId, InviteNotFound, InviteSecret } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { instance, invite } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { database } from "@cs-grenade/observability/dependency";
import { hashInviteSecret } from "@cs-grenade/sync";

import { previewInvite } from "@/features/invites/invites";
import { scopedPGlite } from "./scoped-pglite.ts";

const expiresAt = DateTime.makeUnsafe("2100-01-01T00:00:00Z");

const inviteStorage = Effect.gen(function* () {
  const client = yield* scopedPGlite;
  const database = drizzle({ client, relations });
  const layer = Layer.succeed(Database, database as unknown as Database["Service"]);

  return { database, layer };
});

it.effect.each([
  ["without an expiry", null],
  ["with an expiry", expiresAt],
] as const)("a usable Invite %s can be previewed", ([, expiry]) =>
  Effect.gen(function* () {
    const { database, layer } = yield* inviteStorage;
    const secret = InviteSecret.make("AbCdEfGhIjKlMnOpQrStUv");
    const secretHash = yield* hashInviteSecret(secret);
    yield* Effect.promise(async () => {
      await database.insert(user).values({ id: "owner", name: "Owner", email: "owner@test" });
      await database.insert(instance).values({ ownerId: "owner" });
      await database.insert(invite).values({
        id: InviteId.make("AAAAAAAAAAAAAAAAAAAAAA"),
        secretHash,
        createdById: "owner",
        expiresAt: expiry === null ? null : DateTime.toDateUtc(expiry),
      });
    });

    const preview = yield* Effect.provide(previewInvite(secret), layer);

    assert.deepEqual(preview, { expiresAt: expiry });
  }),
);

it.effect("previewing an Invite measures each database statement once", () =>
  Effect.gen(function* () {
    const { layer } = yield* inviteStorage;
    yield* previewInvite(InviteSecret.make("AbCdEfGhIjKlMnOpQrStUv")).pipe(
      Effect.provide(layer),
      Effect.flip,
    );

    const snapshots = yield* Metric.snapshot;
    const measured = pipe(
      snapshots,
      Array.filter(({ id }) => id === database.metric),
      Array.map(({ attributes }) => attributes?.operation),
    );

    assert.deepEqual(measured, ["Admission.lookupInviteSecret"]);
  }).pipe(Effect.provideService(Metric.MetricRegistry, new globalThis.Map())),
);

it.effect("an Invite link that matches no Invite is not found", () =>
  Effect.gen(function* () {
    const { layer } = yield* inviteStorage;

    const failure = yield* previewInvite(InviteSecret.make("AbCdEfGhIjKlMnOpQrStUv")).pipe(
      Effect.provide(layer),
      Effect.flip,
    );

    deepStrictEqual(failure, new InviteNotFound());
  }),
);
