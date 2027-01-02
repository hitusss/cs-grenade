import type { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { ClientSyncContext } from "../src/context.ts";
import type { Rejection } from "../src/rejection.ts";
import type { SyncSchema } from "../src/schema.ts";
import type { GrenadeLineupMediaArgs } from "./grenade-lineup-args.ts";

import { InputValidationError } from "@rocicorp/zero";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Data, Effect, Option, Predicate, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { relations } from "@cs-grenade/db/relations";
import { migratedPGlite } from "@cs-grenade/db/testing";

import { loadAccess } from "../src/access/load-access.ts";
import { MutationRejected, SyncOperationError } from "../src/errors.ts";
import { radarsUppermostFirst } from "../src/maps/radar-order.ts";
import { mutators } from "../src/mutators.ts";
import { runMutationWithFreshAccess } from "../src/run-mutation.ts";
import { schema, zql as builder } from "../src/schema.ts";
import { grenadeLineupArgs } from "./grenade-lineup-args.ts";
import { makeMediaFixtures } from "./media.ts";

export interface Request {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

interface MapChanges {
  readonly id: string;
  readonly expectedVersion: number;
  readonly name?: string;
  readonly logoMediaId?: string;
  readonly radars?: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly imageMediaId: string;
  }>;
}

class MapFixtureMissing extends Data.TaggedError("MapFixtureMissing")<{ readonly id: string }> {
  override get message() {
    return `The test can't update Map ${this.id} because it doesn't exist. Create it first.`;
  }
}

export class TransactionAborted extends Data.TaggedError("TransactionAborted") {}

class TransactionFailed extends Schema.TaggedError<
  TransactionFailed,
  { readonly brand: unique symbol }
>()("TransactionFailed", { cause: Schema.Defect(), mutatorName: Schema.String }) {
  override get message() {
    const reason = Predicate.isError(this.cause) ? this.cause.message : "unknown cause";

    return `The ${this.mutatorName} test transaction failed: ${reason}. Inspect the transaction cause.`;
  }
}

export const makeZero = () => {
  const client = migratedPGlite();
  const media = makeMediaFixtures(client);
  const database = drizzle({ client, relations });
  const zql = zeroDrizzle(schema, database);

  const runTransaction = Effect.fnUntraced(function* (
    userId: string,
    {
      request,
      afterMutation,
    }: {
      readonly request: Request;
      readonly afterMutation?: (tx: Transaction<SyncSchema>) => Promise<void>;
    },
  ) {
    yield* Effect.promise(() => media.uploadAs(userId));
    const context = yield* Effect.context();
    const run = Effect.runPromiseWith(context);
    yield* Effect.tryPromise({
      try: (signal) =>
        zql.transaction(async (tx) => {
          await run(
            runMutationWithFreshAccess(tx, {
              userId: UserId.make(userId),
              name: request.mutator.mutatorName,
              args: request.args,
            }),
            { signal },
          );
          await afterMutation?.(tx);
        }),
      catch: (cause) =>
        cause instanceof MutationRejected ||
        cause instanceof SyncOperationError ||
        cause instanceof InputValidationError ||
        cause instanceof TransactionAborted
          ? cause
          : new TransactionFailed({ cause, mutatorName: request.mutator.mutatorName }),
    });
  });

  const serverContextOf = Effect.fnUntraced(function* (id: string) {
    const userId = UserId.make(id);
    const access = yield* loadAccess(zql, userId);

    return { location: "server", userId, access } as const;
  });

  const mutateAs = (userId: string, request: Request) => runTransaction(userId, { request });

  const mutateOnClient = (
    mutate: (client: {
      readonly tx: Transaction<SyncSchema>;
      readonly ctx: ClientSyncContext;
    }) => Promise<unknown>,
  ) =>
    Effect.promise(() =>
      zql.transaction(async (tx) => {
        // Zero's client store has no foreign keys, so this keeps Postgres from cascading.
        // https://www.postgresql.org/docs/17/runtime-config-client.html#GUC-SESSION-REPLICATION-ROLE
        await tx.dbTransaction.query("set local session_replication_role = replica", []);
        await mutate({ tx, ctx: { location: "client", userId: "owner" } });
      }),
    );

  const rejectionOf = (userId: string, request: Request) =>
    mutateAs(userId, request).pipe(
      Effect.as(Option.none<Rejection>()),
      Effect.catchTag("MutationRejected", ({ reason }) => Effect.succeedSome(reason)),
    );

  const mapUpdate = Effect.fnUntraced(function* (changes: MapChanges) {
    const map = yield* Effect.promise(() =>
      zql.run(builder.map.where("id", changes.id).related("radars", radarsUppermostFirst).one()),
    );
    if (map === undefined) {
      return yield* Effect.die(new MapFixtureMissing({ id: changes.id }));
    }

    return mutators.maps.update({
      name: map.name,
      logoMediaId: map.logoMediaId,
      radars: Array.map(map.radars, ({ id, name, imageMediaId }) => ({ id, name, imageMediaId })),
      ...changes,
    });
  });

  const updateMapAs = (userId: string, changes: MapChanges) =>
    Effect.flatMap(mapUpdate(changes), (request) => mutateAs(userId, request));

  const mapUpdateRejectionOf = (userId: string, changes: MapChanges) =>
    Effect.flatMap(mapUpdate(changes), (request) => rejectionOf(userId, request));

  const mutate = (request: Request) => mutateAs("owner", request);

  const grenadeLineupWithMedia = (
    id: string,
    {
      landingSpot,
      media: chosenMedia = {
        imageMediaIds: [media.upload("grenadeLineupImage")],
        videoMediaId: null,
      },
    }: { readonly landingSpot: LandingSpotChoice; readonly media?: GrenadeLineupMediaArgs },
  ) =>
    grenadeLineupArgs(id, {
      landingSpot,
      throwRadarId: LandingSpotChoice.guards.New(landingSpot) ? landingSpot.radarId : "mirage-main",
      media: chosenMedia,
    });

  return {
    ...media,
    runTransaction,
    serverContextOf,
    client,
    zql,
    mutateAs,
    mutate,
    mutateOnClient,
    rejectionOf,
    updateMapAs,
    mapUpdateRejectionOf,
    grenadeLineupWithMedia,
  };
};
