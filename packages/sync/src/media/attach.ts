import type { MediaKind } from "@cs-grenade/contracts/media";
import type { Transaction } from "@rocicorp/zero";
import type { SyncContext } from "../context.ts";
import type { SyncSchema } from "../schema.ts";

import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

export interface MediaUse {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly now: number;
}

export const attachMedia = async (
  { tx, ctx, now }: MediaUse,
  mediaId: string,
  kind: MediaKind,
): Promise<void> => {
  if (ctx.location !== "server") return;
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
};

export const detachMedia = async ({ tx, ctx }: MediaUse, mediaId: string): Promise<void> => {
  if (ctx.location !== "server") return;
  await tx.mutate.media.update({ id: mediaId, attachedAt: null });
};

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
