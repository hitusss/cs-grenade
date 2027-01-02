import { Array, pipe, Predicate, Record, SchemaAST } from "effect";
import { HttpApi } from "effect/http-api";

import { admissionErrors } from "@cs-grenade/auth";
import { ServerApi } from "@cs-grenade/contracts/api";
import { mediaPath } from "@cs-grenade/contracts/media";
import { databaseMessages } from "@cs-grenade/db";
import { syncConnectRoute } from "@cs-grenade/observability";
import { workerTelemetry } from "@cs-grenade/observability/policy";
import { MutationRejected, syncOperationErrors } from "@cs-grenade/sync";
import { rateLimitErrors } from "@cs-grenade/utils";

import { accessErrors } from "@/features/access/member-access";
import { authErrors } from "@/features/auth/auth";
import { mediaRecordsErrors } from "@/features/media/media-records";
import { mediaStoreErrors, RangeNotSatisfiable } from "@/features/media/media-store";
import { syncErrors } from "@/features/sync/zero-adapter";
import { syncForwardErrors } from "@/features/sync/zero-route";
import { failureMessages, fields, messages, metrics } from "./telemetry-names.ts";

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
  messages: [...Record.values(messages), ...Record.values(databaseMessages)],
  metrics: Record.values(metrics),
  fields: Record.values(fields),
  failureMessages,
  errors: {
    ConfigError: "configuration",
    ...accessErrors,
    ...admissionErrors,
    ...authErrors,
    ...mediaRecordsErrors,
    ...mediaStoreErrors,
    ...rateLimitErrors,
    ...syncErrors,
    ...syncForwardErrors,
    ...syncOperationErrors,
  },
  expectedErrors,
  expectedSlow: new globalThis.Set([`GET ${syncConnectRoute}`, `POST ${mediaPath}`] as const),
});
