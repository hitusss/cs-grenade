import type { Transaction } from "@rocicorp/zero";
import type { SyncContext } from "../context.ts";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { MediaKind } from "@cs-grenade/contracts/media";

import { operation, query, reject } from "../errors.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

export interface MediaUse {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly now: number;
}

const Upload = Schema.Struct({
  kind: MediaKind,
  attachedAt: Schema.NullOr(Schema.Finite),
  uploadedById: Schema.NullOr(Schema.NonEmptyString),
});

export const attachMedia = Effect.fn(syncOperation("Media.attach"))(function* (
  { tx, ctx, now }: MediaUse,
  mediaId: string,
  kind: MediaKind,
) {
  if (ctx.location === "client") return;
  const media = yield* query("Media.upload", Schema.UndefinedOr(Upload), () =>
    tx.run(zql.media.where("id", mediaId).one()),
  );
  if (
    media === undefined ||
    media.kind !== kind ||
    media.attachedAt !== null ||
    media.uploadedById !== ctx.userID
  ) {
    return yield* reject("That upload can't be used here. Upload the file again.");
  }
  yield* operation("Media.setAttachment", () =>
    tx.mutate.media.update({ id: mediaId, attachedAt: now }),
  );
});

export const detachMedia = Effect.fn(syncOperation("Media.detach"))(function* (
  { tx, ctx }: MediaUse,
  mediaId: string,
) {
  if (ctx.location === "client") return;
  yield* operation("Media.clearAttachment", () =>
    tx.mutate.media.update({ id: mediaId, attachedAt: null }),
  );
});

export const replaceMedia = Effect.fn(syncOperation("Media.replace"))(function* (
  use: MediaUse,
  current: string,
  next: string,
  kind: MediaKind,
) {
  if (current === next) return;
  yield* attachMedia(use, next, kind);
  yield* detachMedia(use, current);
});
