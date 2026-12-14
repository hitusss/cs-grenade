import * as HttpApi from "effect/http-api/HttpApi";
import * as SchemaAST from "effect/SchemaAST";

import { ServerApi } from "@cs-grenade/contracts/api";
import { databaseMessages } from "@cs-grenade/db";
import { workerTelemetry } from "@cs-grenade/observability";

import { MemberAccessError } from "./features/access/member-access.ts";
import { AuthError } from "./features/auth/auth.ts";
import { MediaRecordsError } from "./features/media/media-records.ts";
import { MediaStoreError, RangeNotSatisfiable } from "./features/media/media-store.ts";
import { SyncError } from "./features/sync/handlers.ts";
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
  operations: Object.values(operations),
  messages: [...Object.values(messages), ...Object.values(databaseMessages)],
  metrics: Object.values(metrics),
  fields: Object.values(fields),
  errors: {
    ConfigError: "configuration",
    [AuthError.identifier]: "auth",
    [MemberAccessError.identifier]: "database",
    [MediaRecordsError.identifier]: "database",
    [MediaStoreError.identifier]: "storage",
    [SyncError.identifier]: "sync",
  },
  expected,
});
