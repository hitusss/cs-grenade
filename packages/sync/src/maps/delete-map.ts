import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { Access } from "../access/access.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Option, Effect, Schema } from "effect";

import { can } from "../access/access.ts";
import { operation, query } from "../database.ts";
import { canChangeGrenadeLineup } from "../grenade-lineups/can-change.ts";
import { lockRow } from "../lock-row.ts";
import { Rejection } from "../rejection.ts";
import { syncOperation } from "../telemetry-names.ts";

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
  ), lineups as (
    select g.id, g.created_by_id
    from grenade_lineup g
    join landing_spot s on s.id = g.landing_spot_id
    join radars r on r.id = s.radar_id
  ), blocked as (
    select name, 'grenadeLineups' as reason from map where id = $1 and not $2 and exists (
      select 1 from lineups where not $3 or created_by_id is distinct from $4
    )
    union all
    select name, 'tactics' from map where id = $1 and not $5
      and exists (select from tactic where map_id = $1)
  ), deleted_map as (
    delete from map where id = $1 and not exists (select from blocked)
    returning logo_media_id
  ), deleted_lineups as (
    delete from grenade_lineup g using lineups l
    where g.id = l.id and exists (select from deleted_map)
    returning g.id, g.video_media_id
  ), detached as (
    update media set attached_at = null where id in (
      select logo_media_id from deleted_map
      union all select image_media_id from radars where exists (select from deleted_map)
      union all select video_media_id from deleted_lineups
      union all select i.media_id from grenade_lineup_image i
        join deleted_lineups d on d.id = i.grenade_lineup_id
    )
  )
  select name,reason from blocked`;

export const deleteMapOnServer = Effect.fn(syncOperation("Maps.deleteOnServer"))(function* (
  tx: Transaction<SyncSchema>,
  { access, id }: { readonly access: Access; readonly id: MapId },
) {
  if (!can(access, "map.delete")) {
    return yield* Effect.fail(Rejection.cases.CannotDeleteMap.make({ mapId: id }));
  }

  if (tx.location !== "server") {
    return yield* Effect.fail(Rejection.cases.ServerTransactionRequired.make({ mapId: id }));
  }

  yield* lockRow(tx, { table: "map", id });
  yield* operation("Maps.lockRadars", () => tx.dbTransaction.query(lockRadarsSql, [id]));
  yield* operation("Maps.lockGrenadeLineups", () =>
    tx.dbTransaction.query(lockGrenadeLineupsSql, [id]),
  );

  const canDeleteOwn = canChangeGrenadeLineup(access, {
    grenadeLineup: { createdById: access.userID },
    permission: "grenadeLineup.delete",
  });
  const blocked = yield* query("Maps.deleteBulk", {
    schema: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        reason: Schema.Literals(["grenadeLineups", "tactics"]),
      }),
    ),
    run: async () =>
      Array.fromIterable(
        await tx.dbTransaction.query(deleteMapSql, [
          id,
          can(access, "grenadeLineup.delete"),
          canDeleteOwn,
          access.userID,
          can(access, "tactic.delete"),
        ]),
      ),
  });
  const block = Array.head(blocked);
  if (Option.isSome(block)) {
    const { name, reason } = block.value;
    const conflict = { mapId: id, name };

    return yield* Effect.fail(
      reason === "tactics"
        ? Rejection.cases.MapHasProtectedTactics.make(conflict)
        : Rejection.cases.MapHasProtectedLineups.make(conflict),
    );
  }
});
