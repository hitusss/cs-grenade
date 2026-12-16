import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { Access } from "../access/access.ts";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { can } from "../access/access.ts";
import { query, reject } from "../errors.ts";
import { canChangeGrenadeLineup } from "../grenade-lineups/mutators.ts";
import { syncOperation } from "../telemetry-names.ts";

// PostgreSQL runs the cascades after this statement. Explicitly delete the Grenade Lineups
// because their Throw Positions reference Radars through a non-cascading foreign key.
const deleteMapSql = `
  with radars as (
    select id, image_media_id from radar where map_id = $1
  ), lineups as (
    select g.id, g.created_by_id
    from grenade_lineup g
    join landing_spot s on s.id = g.landing_spot_id
    join radars r on r.id = s.radar_id
  ), blocked as (
    select name || ' has Grenade Lineups you can''t delete.' as message from map where id = $1 and not $2 and exists (
      select 1 from lineups where not $3 or created_by_id is distinct from $4
    )
    union all
    select name || ' has Tactics you can''t delete.' from map where id = $1 and not $5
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
  select message from blocked`;

export const deleteMapOnServer = Effect.fn(syncOperation("Maps.deleteOnServer"))(function* (
  tx: Transaction<SyncSchema>,
  access: Access,
  id: MapId,
) {
  if (!can(access, "map.delete")) return yield* reject("You can't delete Maps.");
  if (tx.location !== "server") return yield* reject("Expected a server transaction.");
  const canDeleteOwn = canChangeGrenadeLineup(
    access,
    { createdById: access.userID },
    "grenadeLineup.delete",
  );
  const [blocked] = yield* query(
    "Maps.deleteBulk",
    Schema.Array(Schema.Struct({ message: Schema.String })),
    async () =>
      Array.from(
        await tx.dbTransaction.query(deleteMapSql, [
          id,
          can(access, "grenadeLineup.delete"),
          canDeleteOwn,
          access.userID,
          can(access, "tactic.delete"),
        ]),
      ),
  );
  if (blocked !== undefined) return yield* reject(blocked.message);
});
