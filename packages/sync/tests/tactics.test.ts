import { assert, it, afterAll, beforeAll, describe } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { Array, Effect } from "effect";

import { Drawing } from "@cs-grenade/contracts/drawing";
import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { RadarUse } from "../src/maps/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { TacticGrenadeLineupConflict } from "../src/tactics/rejections.ts";
import { makeZero } from "./zero.ts";

const {
  client,
  zql,
  mutateAs,
  mutate,
  rejectionOf,
  upload,
  grenadeLineupWithMedia,
  mapUpdateRejectionOf,
} = makeZero();

const drawing = Drawing.cases.Text.make({
  radarId: RadarId.make("mirage-main"),
  color: "#ffffff",
  at: { x: 0.25, y: 0.5 },
  text: "Wait",
  fontSize: 48,
});

const tacticArgs = (id: string) => ({
  id,
  mapId: "mirage",
  name: "First round",
  side: "ct" as const,
  grenadeLineupIds: ["pinned"],
  description: "**Wait**",
  drawings: [drawing],
});

const ctx = { location: "client" as const, userId: "owner" };

const tacticById = (id: string) =>
  Effect.promise(() => zql.run(queries.tactics.byId.fn({ args: { id }, ctx })));

const tacticsAddedBy = (memberId: string) =>
  Effect.promise(() => zql.run(queries.tactics.list.fn({ args: { memberId }, ctx })));

beforeAll(() =>
  Effect.gen(function* () {
    yield* Effect.promise(() =>
      client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('viewer', 'Viewer', 'viewer@test'),
      ('planner', 'Planner', 'planner@test'),
      ('strategist', 'Strategist', 'strategist@test'), ('mapper', 'Mapper', 'mapper@test'),
      ('coach', 'Coach', 'coach@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values
      ('everyone', '@everyone', 0), ('planners', 'Planners', 1), ('mappers', 'Mappers', 2),
      ('coaches', 'Coaches', 3);
    insert into role_permission (role_id, permission) values
      ('planners', 'tactic.create'), ('mappers', 'map.delete'), ('mappers', 'map.update'),
      ('coaches', 'map.create'), ('coaches', 'tactic.create');
    insert into member_role (user_id, role_id) values
      ('planner', 'planners'), ('strategist', 'planners'), ('mapper', 'mappers'),
      ('coach', 'coaches');
  `),
    );
    yield* mutate(
      mutators.maps.create({
        id: "mirage",
        name: "Mirage",
        logoMediaId: upload("mapLogo"),
        radars: [{ id: "mirage-main", name: "Main", imageMediaId: upload("radar") }],
      }),
    );
    yield* mutate(
      mutators.grenadeLineups.create(
        grenadeLineupWithMedia("pinned", {
          landingSpot: LandingSpotChoice.cases.New.make({
            id: LandingSpotId.make("window"),
            radarId: RadarId.make("mirage-main"),
            name: "Window",
            x: 0.5,
            y: 0.25,
          }),
        }),
      ),
    );
  }),
);

afterAll(() => client.close());

describe("Tactics", () => {
  it.effect("a Tactic keeps its Map, Side, drawings and linked Grenade Lineups", () =>
    Effect.gen(function* () {
      yield* mutateAs("planner", mutators.tactics.create(tacticArgs("kept")));

      const tactic = yield* tacticById("kept");
      assert.deepInclude(tactic, {
        createdById: "planner",
        side: "ct",
        name: "First round",
        drawings: [drawing],
      });
      assert.deepEqual(
        Array.map(tactic?.links ?? [], (link) => link.grenadeLineupId),
        ["pinned"],
      );
    }),
  );

  it.effect("a Member's Profile lists only the Tactics they added", () =>
    Effect.gen(function* () {
      yield* mutateAs("strategist", mutators.tactics.create(tacticArgs("listed")));

      const added = yield* tacticsAddedBy("strategist");
      assert.lengthOf(added, 1);
      assert.strictEqual(added[0]?.id, "listed");
      assert.strictEqual(added[0]?.map?.name, "Mirage");

      const addedByViewer = yield* tacticsAddedBy("viewer");
      assert.deepEqual(addedByViewer, []);
    }),
  );

  it.effect("Members without the Permissions can't create, edit or delete Tactics", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.tactics.create(tacticArgs("guarded")));

      const createDenied = yield* rejectionOf(
        "viewer",
        mutators.tactics.create(tacticArgs("denied")),
      );
      assertSome(createDenied, Rejection.cases.CannotCreateTactic.make({ tacticId: "denied" }));

      const editDenied = yield* rejectionOf(
        "viewer",
        mutators.tactics.update({ ...tacticArgs("guarded"), expectedVersion: 1 }),
      );
      assertSome(editDenied, Rejection.cases.CannotEditTactic.make({ tacticId: "guarded" }));

      const deleteDenied = yield* rejectionOf("viewer", mutators.tactics.delete({ id: "guarded" }));
      assertSome(deleteDenied, Rejection.cases.CannotDeleteTactic.make({ tacticId: "guarded" }));
    }),
  );

  it.effect("Members who can add Tactics edit and delete only the ones they added", () =>
    Effect.gen(function* () {
      yield* mutateAs("planner", mutators.tactics.create(tacticArgs("own")));

      const editDenied = yield* rejectionOf(
        "strategist",
        mutators.tactics.update({ ...tacticArgs("own"), expectedVersion: 1 }),
      );
      assertSome(editDenied, Rejection.cases.CannotEditTactic.make({ tacticId: "own" }));

      const deleteDenied = yield* rejectionOf("strategist", mutators.tactics.delete({ id: "own" }));
      assertSome(deleteDenied, Rejection.cases.CannotDeleteTactic.make({ tacticId: "own" }));

      yield* mutateAs(
        "planner",
        mutators.tactics.update({ ...tacticArgs("own"), name: "Renamed", expectedVersion: 1 }),
      );
      const renamed = yield* tacticById("own");
      assert.strictEqual(renamed?.name, "Renamed");

      yield* mutateAs("planner", mutators.tactics.delete({ id: "own" }));
      const deleted = yield* tacticById("own");
      assert.isUndefined(deleted);
    }),
  );

  it.effect("deleting a Map takes the Member's own Tactics with it, but not other Members'", () =>
    Effect.gen(function* () {
      const addMap = (id: string) =>
        mutateAs(
          "coach",
          mutators.maps.create({
            id,
            name: id,
            logoMediaId: upload("mapLogo"),
            radars: [{ id: `${id}-main`, name: "Main", imageMediaId: upload("radar") }],
          }),
        );
      const addTactic = (userId: string, mapId: string) =>
        mutateAs(
          userId,
          mutators.tactics.create({
            ...tacticArgs(`${mapId}-${userId}`),
            mapId,
            drawings: [],
            grenadeLineupIds: [],
          }),
        );
      yield* addMap("solo");
      yield* addTactic("coach", "solo");
      yield* addMap("shared");
      yield* addTactic("coach", "shared");
      yield* addTactic("planner", "shared");

      const denied = yield* rejectionOf("coach", mutators.maps.delete({ id: "shared" }));
      assertSome(
        denied,
        Rejection.cases.MapHasProtectedTactics.make({ mapId: "shared", name: "shared" }),
      );

      yield* mutateAs("coach", mutators.maps.delete({ id: "solo" }));
      const deleted = yield* tacticById("solo-coach");
      assert.isUndefined(deleted);
    }),
  );

  it.effect("a Tactic links each Grenade Lineup of its Map at most once", () =>
    Effect.gen(function* () {
      const unavailable = yield* rejectionOf(
        "owner",
        mutators.tactics.create({ ...tacticArgs("links"), grenadeLineupIds: ["pinned", "gone"] }),
      );
      assertSome(
        unavailable,
        Rejection.cases.InvalidTacticGrenadeLineups.make({
          mapId: "mirage",
          tacticId: "links",
          conflict: TacticGrenadeLineupConflict.cases.UnavailableOnMap.make({
            grenadeLineupId: "gone",
          }),
        }),
      );

      const repeated = yield* rejectionOf(
        "owner",
        mutators.tactics.create({ ...tacticArgs("links"), grenadeLineupIds: ["pinned", "pinned"] }),
      );
      assertSome(
        repeated,
        Rejection.cases.InvalidTacticGrenadeLineups.make({
          mapId: "mirage",
          tacticId: "links",
          conflict: TacticGrenadeLineupConflict.cases.Repeated.make({ grenadeLineupId: "pinned" }),
        }),
      );
    }),
  );

  it.effect("a Tactic can't have drawings on another Map's Radar", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.tactics.create(tacticArgs("drawn")));

      const outsideMap = yield* rejectionOf(
        "owner",
        mutators.tactics.update({
          ...tacticArgs("drawn"),
          expectedVersion: 1,
          drawings: [{ ...drawing, radarId: "inferno-main" }],
        }),
      );
      assertSome(
        outsideMap,
        Rejection.cases.DrawingOutsideMap.make({
          mapId: "mirage",
          tacticId: "drawn",
          radarId: "inferno-main",
        }),
      );
    }),
  );

  it.effect("a Radar with a Tactic's drawings can't be removed", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "coach",
        mutators.maps.create({
          id: "drawn-map",
          name: "Drawn",
          logoMediaId: upload("mapLogo"),
          radars: [
            { id: "drawn-upper", name: "Upper", imageMediaId: upload("radar") },
            { id: "drawn-lower", name: "Lower", imageMediaId: upload("radar") },
          ],
        }),
      );
      yield* mutate(
        mutators.tactics.create({
          ...tacticArgs("on-lower"),
          mapId: "drawn-map",
          drawings: [{ ...drawing, radarId: "drawn-lower" }],
          grenadeLineupIds: [],
        }),
      );
      const withoutLower = {
        id: "drawn-map",
        expectedVersion: 1,
        radars: [{ id: "drawn-upper", name: "Upper", imageMediaId: upload("radar") }],
      };
      const inUse = { mapId: "drawn-map", radarId: "drawn-lower", name: "Lower" };

      const shownUse = yield* mapUpdateRejectionOf("coach", withoutLower);
      assertSome(
        shownUse,
        Rejection.cases.RadarInUse.make({ ...inUse, use: RadarUse.cases.Drawing.make({}) }),
      );

      const hiddenUse = yield* mapUpdateRejectionOf("mapper", withoutLower);
      assertSome(hiddenUse, Rejection.cases.RadarInUse.make(inUse));
    }),
  );

  it.effect("editing a Tactic can unlink its Grenade Lineups, and a stale edit is refused", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.tactics.create(tacticArgs("edited")));
      yield* mutate(
        mutators.tactics.update({
          ...tacticArgs("edited"),
          expectedVersion: 1,
          name: "Revised",
          grenadeLineupIds: [],
        }),
      );

      const staleUpdate = yield* rejectionOf(
        "owner",
        mutators.tactics.update({
          ...tacticArgs("edited"),
          expectedVersion: 1,
          name: "Overwritten",
        }),
      );
      assertSome(staleUpdate, Rejection.cases.StaleTactic.make({ tacticId: "edited" }));

      const tactic = yield* tacticById("edited");
      assert.deepInclude(tactic, { name: "Revised", links: [] });
    }),
  );

  it.effect("a deleted Tactic is gone", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.tactics.create(tacticArgs("deleted")));
      yield* mutate(mutators.tactics.delete({ id: "deleted" }));

      const tactic = yield* tacticById("deleted");
      assert.isUndefined(tactic);
    }),
  );

  it.effect("a Map with Tactics can't be deleted without the Permission to delete them", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.tactics.create({ ...tacticArgs("protected"), grenadeLineupIds: [] }));
      yield* mutate(mutators.grenadeLineups.delete({ id: "pinned" }));

      const protectedTactics = yield* rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }));
      assertSome(
        protectedTactics,
        Rejection.cases.MapHasProtectedContent.make({ mapId: "mirage", name: "Mirage" }),
      );
    }),
  );
});
