import { createFileRoute } from "@tanstack/react-router";
import * as Schema from "effect/Schema";

import { JoinError } from "@/features/auth/join-error";
import { SetupPage } from "@/features/ownership/setup-page";

const SetupSearch = Schema.Struct({
  token: Schema.optional(Schema.String),
  error: Schema.optional(JoinError),
});

export const Route = createFileRoute("/setup")({
  validateSearch: Schema.toStandardSchemaV1(SetupSearch),
  head: () => ({ meta: [{ name: "referrer", content: "no-referrer" }] }),
  component: Setup,
});

function Setup() {
  const { token, error } = Route.useSearch();
  return <SetupPage token={token} error={error} />;
}
