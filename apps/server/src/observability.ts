import { SchemaAST } from "effect";
import { HttpApi } from "effect/http-api";

import { authOperations } from "@cs-grenade/auth";
import { ServerApi } from "@cs-grenade/contracts/api";
import { databaseMessages } from "@cs-grenade/db";
import { workerTelemetry } from "@cs-grenade/observability";
import { syncOperations } from "@cs-grenade/sync";

import { MemberAccessError } from "@/features/access/member-access";
import { AuthError } from "@/features/auth/auth";
import { InviteLookupError } from "@/features/invites/invites";
import { MediaRecordsError } from "@/features/media/media-records";
import { MediaStoreError, RangeNotSatisfiable } from "@/features/media/media-store";
import { SetupStatusError } from "@/features/ownership/ownership";
import { SyncError } from "@/features/sync/zero-adapter";
import { fields, messages, metrics, operations } from "./telemetry-names.ts";

const expected = new Set([RangeNotSatisfiable.identifier]);
HttpApi.reflect(ServerApi, {
  onGroup: () => {},
  onEndpoint: ({ errors }) => {
    for (const [status, schemas] of errors) {
      if (status < 400 || status >= 500) continue;
      for (const schema of schemas) {
        const name = SchemaAST.resolveIdentifier(schema.ast);
        if (name) expected.add(name);
      }
    }
  },
});

export const telemetry = workerTelemetry("server", {
  operations: [...Object.values(operations), ...syncOperations, ...authOperations],
  messages: [...Object.values(messages), ...Object.values(databaseMessages)],
  metrics: Object.values(metrics),
  fields: Object.values(fields),
  errors: {
    ConfigError: "configuration",
    [AuthError.identifier]: "auth",
    [InviteLookupError.identifier]: "database",
    [SetupStatusError.identifier]: "database",
    [MemberAccessError.identifier]: "database",
    [MediaRecordsError.identifier]: "database",
    [MediaStoreError.identifier]: "storage",
    [SyncError.identifier]: "sync",
  },
  expected,
});
