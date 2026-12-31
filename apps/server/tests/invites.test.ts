import { assert, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/pglite";
import { DateTime, Effect, Layer } from "effect";

import { InviteId, InviteSecret } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { relations } from "@cs-grenade/db/relations";
import { instance, invite } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { hashInviteSecret } from "@cs-grenade/sync";

import { InviteRepository, previewInvite } from "@/features/invites/invites";
import { scopedPGlite } from "./scoped-pglite.ts";

const expiresAt = DateTime.makeUnsafe("2100-01-01T00:00:00Z");

it.effect.each([
  ["without an expiry", null],
  ["with an expiry", expiresAt],
] as const)("a usable Invite %s can be previewed", ([, expiry]) =>
  Effect.gen(function* () {
    const client = yield* scopedPGlite;
    const database = drizzle({ client, relations });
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
    const databaseLayer = Layer.succeed(Database, database as unknown as Database["Service"]);

    const preview = yield* previewInvite(secret).pipe(
      Effect.provide(Layer.provide(InviteRepository.layer, databaseLayer)),
    );

    assert.deepEqual(preview, { expiresAt: expiry });
  }),
);
