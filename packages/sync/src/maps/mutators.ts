import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Clock, Effect, Option, Schema } from "effect";

import { MapDraft, MapId, MapName } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";
import { initialVersion } from "@cs-grenade/contracts/version";

import { can } from "../access/access.ts";
import { canChangeContent } from "../access/can-change-content.ts";
import { CreatorId } from "../access/creator-id.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { deleteMapOnServer } from "./delete-map.ts";
import { deleteMapContentsOnClient, loadMapContents } from "./map-contents.ts";
import { rejectTakenName } from "./reject-taken-name.ts";
import { saveRadars } from "./save-radars.ts";

const VersionedMap = Schema.Struct({
  id: MapId,
  name: MapName,
  logoMediaId: MediaId,
  createdById: CreatorId,
  version: Schema.Int,
});

const CreateMap = Schema.Struct({ id: MapId, ...MapDraft.fields });

const UpdateMap = Schema.Struct({ ...CreateMap.fields, expectedVersion: Schema.Int });

const DeleteMap = Schema.Struct({ id: MapId });

const findStoredMap = (tx: Transaction<SyncSchema>, mapId: MapId) =>
  query("Maps.lookup", {
    schema: Schema.OptionFromUndefinedOr(VersionedMap),
    run: () => tx.run(zql.map.where("id", mapId).one()),
  });

export const mapMutators = {
  create: defineWorkflow("Maps.create", {
    schema: CreateMap,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "map.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateMap.make({ mapId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.map.where("id", args.id),
        onConflict: Rejection.cases.DuplicateMap.make({ mapId: args.id }),
      });

      yield* rejectTakenName(tx, { name: args.name, mapId: args.id });

      const now = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now };
      yield* attachMedia(use, { mediaId: args.logoMediaId, kind: "mapLogo" });

      yield* operation("Maps.insert", () =>
        tx.mutate.map.insert({
          id: args.id,
          name: args.name,
          logoMediaId: args.logoMediaId,
          createdById: ctx.userId,
          version: initialVersion,
          createdAt: now,
          updatedAt: now,
        }),
      );
      yield* saveRadars(use, { mapId: args.id, radarsUppermostFirst: args.radars });
    },
  }),
  update: defineWorkflow("Maps.update", {
    schema: UpdateMap,
    body: function* ({ tx, ctx, args }) {
      const storedMap = yield* findStoredMap(tx, args.id);
      if (Option.isNone(storedMap)) {
        return yield* Effect.fail(Rejection.cases.MissingMap.make({ mapId: args.id }));
      }

      const map = storedMap.value;
      if (
        ctx.location === "server" &&
        !canChangeContent(ctx.access, {
          content: "map",
          action: "update",
          createdById: map.createdById,
        })
      ) {
        return yield* Effect.fail(Rejection.cases.CannotEditMap.make({ mapId: args.id }));
      }

      yield* rejectStaleVersion(tx, {
        table: "map",
        id: map.id,
        currentVersion: map.version,
        expectedVersion: args.expectedVersion,
        onStale: Rejection.cases.StaleMap.make({ mapId: map.id }),
      });

      yield* rejectTakenName(tx, { name: args.name, mapId: map.id });

      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now: nextUpdatedAt };
      yield* replaceMedia(use, {
        current: map.logoMediaId,
        next: args.logoMediaId,
        kind: "mapLogo",
      });
      yield* operation("Maps.updateRow", () =>
        tx.mutate.map.update({
          id: map.id,
          name: args.name,
          logoMediaId: args.logoMediaId,
          version: args.expectedVersion + 1,
          updatedAt: nextUpdatedAt,
        }),
      );
      yield* saveRadars(use, { mapId: map.id, radarsUppermostFirst: args.radars });
    },
  }),
  delete: defineWorkflow("Maps.delete", {
    schema: DeleteMap,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && tx.location === "server") {
        yield* deleteMapOnServer(tx, { access: ctx.access, id: args.id });
      } else {
        const storedMap = yield* findStoredMap(tx, args.id);
        if (Option.isNone(storedMap)) {
          return;
        }

        const map = storedMap.value;
        const contents = yield* loadMapContents(tx, map.id);
        const now = yield* Clock.currentTimeMillis;
        const use = { tx, ctx, now };
        yield* deleteMapContentsOnClient(use, contents);

        yield* operation("Maps.deleteRow", () => tx.mutate.map.delete({ id: map.id }));
        yield* detachMedia(use, map.logoMediaId);
      }
    },
  }),
};
