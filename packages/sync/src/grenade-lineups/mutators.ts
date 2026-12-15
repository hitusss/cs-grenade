import type { MediaId } from "@cs-grenade/contracts/media";
import type { Access } from "../access/access.ts";
import type { MediaUse } from "../media/attach.ts";

import * as Schema from "effect/Schema";

import {
  describesOtherMovement,
  GrenadeLineupDraft,
  type LandingSpotChoice,
} from "@cs-grenade/contracts/grenade-lineups";

import { can } from "../access/access.ts";
import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";

const GrenadeLineupId = Schema.String.check(Schema.isNonEmpty()).pipe(
  Schema.brand("GrenadeLineupId"),
);

const SaveGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  ...GrenadeLineupDraft.fields,
}).check(describesOtherMovement);
type SaveGrenadeLineup = typeof SaveGrenadeLineup.Type;

const DeleteGrenadeLineup = Schema.Struct({ id: GrenadeLineupId });

export const canChangeGrenadeLineup = (
  access: Access,
  grenadeLineup: { readonly createdById: string | null },
  permission: "grenadeLineup.update" | "grenadeLineup.delete",
): boolean =>
  can(access, permission) ||
  (grenadeLineup.createdById === access.userID && can(access, "grenadeLineup.create"));

const chooseLandingSpot = async (
  { tx, now }: MediaUse,
  choice: LandingSpotChoice,
): Promise<string> => {
  if (choice._tag === "Existing") {
    if ((await tx.run(zql.landingSpot.where("id", choice.id).one())) === undefined) {
      reject("That Landing Spot no longer exists.");
    }
    return choice.id;
  }
  await rejectExistingId(
    tx,
    zql.landingSpot.where("id", choice.id).one(),
    "A Landing Spot with this id already exists.",
  );
  if ((await tx.run(zql.radar.where("id", choice.radarId).one())) === undefined) {
    reject("That Radar no longer exists.");
  }
  await tx.mutate.landingSpot.insert({
    id: choice.id,
    radarId: choice.radarId,
    name: choice.name,
    x: choice.x,
    y: choice.y,
    createdAt: now,
    updatedAt: now,
  });
  return choice.id;
};

const rejectThrowFromAnotherMap = async (
  { tx }: MediaUse,
  landingSpotId: string,
  throwRadarId: string,
) => {
  const landingSpot = await tx.run(
    zql.landingSpot.where("id", landingSpotId).related("radar").one(),
  );
  if (landingSpot?.radar === undefined) return reject("That Landing Spot no longer exists.");
  const throwRadar = await tx.run(zql.radar.where("id", throwRadarId).one());
  if (throwRadar === undefined) return reject("The Throw Position's Radar no longer exists.");
  if (landingSpot.radar.mapId !== throwRadar.mapId) {
    reject("Throw from the same Map as the Landing Spot.");
  }
};

const removeLandingSpotIfUnused = async ({ tx }: MediaUse, landingSpotId: string) => {
  const remaining = await tx.run(zql.grenadeLineup.where("landingSpotId", landingSpotId).one());
  if (remaining === undefined) await tx.mutate.landingSpot.delete({ id: landingSpotId });
};

const saveImages = async (
  use: MediaUse,
  grenadeLineupId: string,
  mediaIds: ReadonlyArray<MediaId>,
) => {
  const { tx } = use;
  const current = await tx.run(zql.grenadeLineupImage.where("grenadeLineupId", grenadeLineupId));
  for (const image of current) {
    if (!mediaIds.includes(image.mediaId)) {
      await tx.mutate.grenadeLineupImage.delete({ mediaId: image.mediaId });
      await detachMedia(use, image.mediaId);
    }
  }
  for (const [sortOrder, mediaId] of mediaIds.entries()) {
    const kept = current.find((image) => image.mediaId === mediaId);
    if (kept === undefined) {
      await attachMedia(use, mediaId, "grenadeLineupImage");
      await tx.mutate.grenadeLineupImage.insert({ mediaId, grenadeLineupId, sortOrder });
    } else if (kept.sortOrder !== sortOrder) {
      await tx.mutate.grenadeLineupImage.update({ mediaId, sortOrder });
    }
  }
};

const columnsOf = (args: SaveGrenadeLineup, landingSpotId: string, now: number) => ({
  id: args.id,
  landingSpotId,
  name: args.name,
  grenade: args.grenade,
  side: args.side,
  throwRadarId: args.throwPosition.radarId,
  throwX: args.throwPosition.x,
  throwY: args.throwPosition.y,
  mouseButton: args.mouseButton,
  jumpThrow: args.jumpThrow,
  movement: args.movement,
  otherMovement: args.otherMovement,
  airTime: args.airTime,
  description: args.description,
  videoMediaId: args.media.videoMediaId,
  updatedAt: now,
});

export const deleteGrenadeLineupKeepingLandingSpot = async (
  use: MediaUse,
  grenadeLineup: { readonly id: string; readonly videoMediaId: string | null },
) => {
  const { tx } = use;
  // Postgres cascades to the images, but Zero's client store needs them deleted too.
  const images = await tx.run(zql.grenadeLineupImage.where("grenadeLineupId", grenadeLineup.id));
  for (const image of images) {
    await tx.mutate.grenadeLineupImage.delete({ mediaId: image.mediaId });
    await detachMedia(use, image.mediaId);
  }
  await tx.mutate.grenadeLineup.delete({ id: grenadeLineup.id });
  if (grenadeLineup.videoMediaId !== null) await detachMedia(use, grenadeLineup.videoMediaId);
};

export const grenadeLineupMutators = {
  create: defineMutator(Schema.toStandardSchemaV1(SaveGrenadeLineup), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "grenadeLineup.create")) {
      reject("You can't add Grenade Lineups.");
    }
    await rejectExistingId(
      tx,
      zql.grenadeLineup.where("id", args.id).one(),
      "A Grenade Lineup with this id already exists.",
    );
    const now = Date.now();
    const use = { tx, ctx, now };
    const landingSpotId = await chooseLandingSpot(use, args.landingSpot);
    await rejectThrowFromAnotherMap(use, landingSpotId, args.throwPosition.radarId);
    if (args.media.videoMediaId !== null) {
      await attachMedia(use, args.media.videoMediaId, "grenadeLineupVideo");
    }
    await tx.mutate.grenadeLineup.insert({
      ...columnsOf(args, landingSpotId, now),
      createdById: ctx.userID,
      createdAt: now,
    });
    await saveImages(use, args.id, args.media.imageMediaIds);
  }),
  update: defineMutator(Schema.toStandardSchemaV1(SaveGrenadeLineup), async ({ tx, ctx, args }) => {
    const current = await tx.run(zql.grenadeLineup.where("id", args.id).one());
    if (current === undefined) return reject("That Grenade Lineup no longer exists.");
    if (
      ctx.location === "server" &&
      !canChangeGrenadeLineup(ctx.access, current, "grenadeLineup.update")
    ) {
      reject("You can't edit this Grenade Lineup.");
    }
    const now = Date.now();
    const use = { tx, ctx, now };
    const landingSpotId = await chooseLandingSpot(use, args.landingSpot);
    await rejectThrowFromAnotherMap(use, landingSpotId, args.throwPosition.radarId);
    const video = { current: current.videoMediaId, next: args.media.videoMediaId };
    if (video.current !== null && video.next !== null) {
      await replaceMedia(use, video.current, video.next, "grenadeLineupVideo");
    } else if (video.next !== null) {
      await attachMedia(use, video.next, "grenadeLineupVideo");
    } else if (video.current !== null) {
      await detachMedia(use, video.current);
    }
    await tx.mutate.grenadeLineup.update(columnsOf(args, landingSpotId, now));
    await saveImages(use, args.id, args.media.imageMediaIds);
    if (current.landingSpotId !== landingSpotId) {
      await removeLandingSpotIfUnused(use, current.landingSpotId);
    }
  }),
  delete: defineMutator(
    Schema.toStandardSchemaV1(DeleteGrenadeLineup),
    async ({ tx, ctx, args }) => {
      const grenadeLineup = await tx.run(zql.grenadeLineup.where("id", args.id).one());
      if (grenadeLineup === undefined) return;
      if (
        ctx.location === "server" &&
        !canChangeGrenadeLineup(ctx.access, grenadeLineup, "grenadeLineup.delete")
      ) {
        reject("You can't delete this Grenade Lineup.");
      }
      const use = { tx, ctx, now: Date.now() };
      await deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
      await removeLandingSpotIfUnused(use, grenadeLineup.landingSpotId);
    },
  ),
};
