import { Array, pipe, Predicate, Record, SchemaAST } from "effect";
import { HttpApi } from "effect/http-api";

import { admissionErrors, authOperations } from "@cs-grenade/auth";
import { ServerApi } from "@cs-grenade/contracts/api";
import { databaseMessages } from "@cs-grenade/db";
import { workerTelemetry } from "@cs-grenade/observability";
import { MutationRejected, syncOperationErrors, syncOperations } from "@cs-grenade/sync";
import { rateLimitErrors } from "@cs-grenade/utils";

import { accessErrors } from "@/features/access/member-access";
import { authErrors } from "@/features/auth/auth";
import { inviteErrors } from "@/features/invites/invites";
import { mediaRecordsErrors } from "@/features/media/media-records";
import { mediaStoreErrors, RangeNotSatisfiable } from "@/features/media/media-store";
import { ownershipErrors } from "@/features/ownership/ownership";
import { syncErrors } from "@/features/sync/zero-adapter";
import { syncForwardErrors } from "@/features/sync/zero-route";
import { failureMessages, fields, messages, metrics, operations } from "./telemetry-names.ts";

const expectedErrors = new globalThis.Set<string>([
  RangeNotSatisfiable.identifier,
  MutationRejected.identifier,
]);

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
  operations: [...Record.values(operations), ...syncOperations, ...authOperations],
  messages: [...Record.values(messages), ...Record.values(databaseMessages)],
  metrics: Record.values(metrics),
  fields: Record.values(fields),
  failureMessages,
  errors: {
    ConfigError: "configuration",
    ...accessErrors,
    ...admissionErrors,
    ...authErrors,
    ...inviteErrors,
    ...mediaRecordsErrors,
    ...mediaStoreErrors,
    ...ownershipErrors,
    ...rateLimitErrors,
    ...syncErrors,
    ...syncForwardErrors,
    ...syncOperationErrors,
  },
  expectedErrors,
});
