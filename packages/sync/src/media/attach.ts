import type { MediaKind } from "@cs-grenade/contracts/media";
import type { Transaction } from "@rocicorp/zero";
import type { ServerSyncContext, SyncContext } from "../context.ts";
import type { SyncSchema } from "../schema.ts";

import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

export interface MediaUse {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly now: number;
}

interface ServerMediaUse extends MediaUse {
  readonly ctx: ServerSyncContext;
}

const serverOnly =
  <Args extends ReadonlyArray<unknown>>(
    change: (use: ServerMediaUse, ...args: Args) => Promise<void>,
  ) =>
  async ({ tx, ctx, now }: MediaUse, ...args: Args): Promise<void> => {
    if (ctx.location === "server") await change({ tx, ctx, now }, ...args);
  };

export const attachMedia = serverOnly(
  async ({ tx, ctx, now }, mediaId: string, kind: MediaKind) => {
    const media = await tx.run(zql.media.where("id", mediaId).one());
    if (
      media === undefined ||
      media.kind !== kind ||
      media.attachedAt !== null ||
      media.uploadedById !== ctx.userID
    ) {
      reject("That upload can't be used here. Upload the file again.");
    }
    await tx.mutate.media.update({ id: mediaId, attachedAt: now });
  },
);

export const detachMedia = serverOnly(async ({ tx }, mediaId: string) => {
  await tx.mutate.media.update({ id: mediaId, attachedAt: null });
});

export const replaceMedia = async (
  use: MediaUse,
  current: string,
  next: string,
  kind: MediaKind,
): Promise<void> => {
  if (current === next) return;
  await attachMedia(use, next, kind);
  await detachMedia(use, current);
};
