import type { Permission } from "@cs-grenade/contracts/access";
import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { Access } from "../access/access.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Option, Effect, Schema } from "effect";

import { can } from "../access/access.ts";
import { canChangeContent } from "../access/can-change-content.ts";
import { CreatorId } from "../access/creator-id.ts";
import { operation, query } from "../database.ts";
import { lockRow } from "../lock-row.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

const ProtectedContents = Schema.Literals(["grenadeLineups", "tactics"]);
type ProtectedContents = typeof ProtectedContents.Type;

const protectedContents = {
  grenadeLineups: (map) => Rejection.cases.MapHasProtectedGrenadeLineups.make(map),
  tactics: (map) => Rejection.cases.MapHasProtectedTactics.make(map),
} satisfies globalThis.Record<
  ProtectedContents,
  (map: { readonly mapId: MapId; readonly name: string }) => Rejection
>;

const permissionToSee = {
  grenadeLineups: "grenadeLineup.read",
  tactics: "tactic.read",
} satisfies globalThis.Record<ProtectedContents, Permission>;

const lockRadarsSql = "select id from radar where map_id = $1 order by id for update";

const lockGrenadeLineupsSql = `
  select g.id
  from grenade_lineup g
  join landing_spot s on s.id = g.landing_spot_id
  join radar r on r.id = s.radar_id
  where r.map_id = $1
  order by g.id
  for update of g`;

// PostgreSQL runs the cascades after this statement. Explicitly delete the Grenade Lineups
// because their foreign keys to Landing Spots and Radars do not cascade.
const deleteMapSql = `
  with radars as (
    select id, image_media_id from radar where map_id = $1
  ), grenade_lineups as (
    select g.id, g.created_by_id
    from grenade_lineup g
    join landing_spot s on s.id = g.landing_spot_id
    join radars r on r.id = s.radar_id
  ), blocked as (
    select name, 'grenadeLineups' as reason from map where id = $1 and not $2 and exists (
      select 1 from grenade_lineups where not $3 or created_by_id is distinct from $4
    )
    union all
    select name, 'tactics' from map where id = $1 and not $5
      and exists (
        select from tactic
        where map_id = $1 and (not $6 or created_by_id is distinct from $4)
      )
  ), deleted_map as (
    delete from map where id = $1 and not exists (select from blocked)
    returning logo_media_id
  ), deleted_grenade_lineups as (
    delete from grenade_lineup g using grenade_lineups l
    where g.id = l.id and exists (select from deleted_map)
    returning g.id, g.video_media_id
  ), detached as (
    update media set attached_at = null where id in (
      select logo_media_id from deleted_map
      union all select image_media_id from radars where exists (select from deleted_map)
      union all select video_media_id from deleted_grenade_lineups
      union all select i.media_id from grenade_lineup_image i
        join deleted_grenade_lineups d on d.id = i.grenade_lineup_id
    )
  )
  select name,reason from blocked`;

export const deleteMapOnServer = Effect.fn(syncOperation("Maps.deleteOnServer"))(function* (
  tx: Transaction<SyncSchema>,
  { access, id }: { readonly access: Access; readonly id: MapId },
) {
  if (tx.location !== "server") {
    return yield* Effect.fail(Rejection.cases.ServerTransactionRequired.make({ mapId: id }));
  }

  yield* lockRow(tx, { table: "map", id });
  const storedMap = yield* query("Maps.lookup", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ createdById: CreatorId })),
    run: () => tx.run(zql.map.where("id", id).one()),
  });
  if (Option.isNone(storedMap)) {
    return;
  }

  const { createdById } = storedMap.value;
  if (!canChangeContent(access, { content: "map", action: "delete", createdById })) {
    return yield* Effect.fail(Rejection.cases.CannotDeleteMap.make({ mapId: id }));
  }

  yield* operation("Maps.lockRadars", () => tx.dbTransaction.query(lockRadarsSql, [id]));
  yield* operation("Maps.lockGrenadeLineups", () =>
    tx.dbTransaction.query(lockGrenadeLineupsSql, [id]),
  );

  const canDeleteOwn = (content: "grenadeLineup" | "tactic") =>
    canChangeContent(access, { content, action: "delete", createdById: access.userId });
  const blocked = yield* query("Maps.deleteBulk", {
    schema: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        reason: ProtectedContents,
      }),
    ),
    run: async () =>
      Array.fromIterable(
        await tx.dbTransaction.query(deleteMapSql, [
          id,
          can(access, "grenadeLineup.delete"),
          canDeleteOwn("grenadeLineup"),
          access.userId,
          can(access, "tactic.delete"),
          canDeleteOwn("tactic"),
        ]),
      ),
  });
  const block = Array.head(blocked);
  if (Option.isSome(block)) {
    const { name, reason } = block.value;
    const conflict = { mapId: id, name };

    return yield* Effect.fail(
      can(access, permissionToSee[reason])
        ? protectedContents[reason](conflict)
        : Rejection.cases.MapHasProtectedContent.make(conflict),
    );
  }
});
