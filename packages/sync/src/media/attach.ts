import type { Transaction } from "@rocicorp/zero";
import type { SyncContext } from "../context.ts";
import type { SyncSchema } from "../schema.ts";

import { Option, Effect, Schema } from "effect";

import { MediaKind } from "@cs-grenade/contracts/media";

import { operation, query } from "../database.ts";
import { lockRow } from "../lock-row.ts";
import { Rejection } from "../rejection.ts";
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
});

export const attachMedia = Effect.fn(syncOperation("Media.attach"))(function* (
  { tx, ctx, now }: MediaUse,
  { mediaId, kind }: { readonly mediaId: string; readonly kind: MediaKind },
) {
  if (ctx.location === "client") {
    return;
  }

  yield* lockRow(tx, { table: "media", id: mediaId });
  const upload = yield* query("Media.upload", {
    schema: Schema.OptionFromUndefinedOr(Upload),
    run: () => tx.run(zql.media.where("id", mediaId).where("uploadedById", ctx.userId).one()),
  });
  if (Option.isNone(upload)) {
    return yield* Effect.fail(Rejection.cases.UnavailableUpload.make({ mediaId, expected: kind }));
  }

  const media = upload.value;
  if (media.kind !== kind) {
    return yield* Effect.fail(
      Rejection.cases.WrongUploadKind.make({ mediaId, expected: kind, actual: media.kind }),
    );
  }

  if (media.attachedAt !== null) {
    return yield* Effect.fail(
      Rejection.cases.UploadAlreadyAttached.make({ mediaId, expected: kind }),
    );
  }

  yield* operation("Media.setAttachment", () =>
    tx.mutate.media.update({ id: mediaId, attachedAt: now }),
  );
});

export const detachMedia = Effect.fn(syncOperation("Media.detach"))(function* (
  { tx, ctx }: MediaUse,
  mediaId: string,
) {
  if (ctx.location === "client") {
    return;
  }

  yield* operation("Media.clearAttachment", () =>
    tx.mutate.media.update({ id: mediaId, attachedAt: null }),
  );
});

export const replaceMedia = Effect.fn(syncOperation("Media.replace"))(function* (
  use: MediaUse,
  {
    current,
    next,
    kind,
  }: { readonly current: string; readonly next: string; readonly kind: MediaKind },
) {
  if (current === next) {
    return;
  }

  yield* attachMedia(use, { mediaId: next, kind });
  yield* detachMedia(use, current);
});
