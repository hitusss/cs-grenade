import type { MediaKind } from "@cs-grenade/contracts/media";
import type { Transaction } from "@rocicorp/zero";
import type { SyncContext } from "../context.ts";
import type { SyncSchema } from "../schema.ts";

import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

/**
 * Media rows never reach the browser, so these run on the server only. The browser
 * applies the rest of the mutation, and the server's run is the one that counts.
 */
export interface MediaUse {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly now: number;
}

/**
 * Marks an upload as used, so it's kept. Only its uploader can use it, once, and only
 * where its kind belongs: no one can reuse someone else's upload, or a Radar as a logo.
 */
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

/** Marks media as unused. It's deleted the next time unused uploads are cleaned up. */
export const detachMedia = async ({ tx, ctx }: MediaUse, mediaId: string): Promise<void> => {
  if (ctx.location !== "server") return;
  await tx.mutate.media.update({ id: mediaId, attachedAt: null });
};

/** Swaps the media something uses, when it changed. */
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
