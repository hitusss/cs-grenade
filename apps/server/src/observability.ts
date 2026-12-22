import { Array, pipe, Predicate, SchemaAST } from "effect";
import { HttpApi } from "effect/http-api";

import { authOperations } from "@cs-grenade/auth";
import { ServerApi } from "@cs-grenade/contracts/api";
import { databaseMessages } from "@cs-grenade/db";
import { workerTelemetry } from "@cs-grenade/observability";
import { syncOperations } from "@cs-grenade/sync";

import { accessErrors } from "@/features/access/member-access";
import { authErrors } from "@/features/auth/auth";
import { inviteErrors } from "@/features/invites/invites";
import { mediaRecordsErrors } from "@/features/media/media-records";
import { mediaStoreErrors, RangeNotSatisfiable } from "@/features/media/media-store";
import { ownershipErrors } from "@/features/ownership/ownership";
import { syncErrors } from "@/features/sync/zero-adapter";
import { failureMessages, fields, messages, metrics, operations } from "./telemetry-names.ts";

const expectedErrors = new Set([RangeNotSatisfiable.identifier]);

HttpApi.reflect(ServerApi, {
  onGroup: () => {},
  onEndpoint: ({ errors }) => {
    for (const [status, schemas] of errors) {
      if (status < 400 || status >= 500) {
        continue;
      }

      const names = pipe(
        schemas,
        Array.map((schema) => SchemaAST.resolveIdentifier(schema.ast)),
        Array.filter(Predicate.isNotUndefined),
      );
      for (const name of names) {
        expectedErrors.add(name);
      }
    }
  },
});

export const telemetry = workerTelemetry("server", {
  operations: [...Object.values(operations), ...syncOperations, ...authOperations],
  messages: [...Object.values(messages), ...Object.values(databaseMessages)],
  metrics: Object.values(metrics),
  fields: Object.values(fields),
  failureMessages,
  errors: {
    SyncForwardFailed: "sync",
    ConfigError: "configuration",
    ...accessErrors,
    ...authErrors,
    ...inviteErrors,
    ...mediaRecordsErrors,
    ...mediaStoreErrors,
    ...ownershipErrors,
    ...syncErrors,
  },
  expectedErrors,
});
