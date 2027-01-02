import { createFileRoute } from "@tanstack/react-router";
import { Option, Schema } from "effect";

import { joinErrorOf } from "@/features/auth/join-error";
import { SetupPage } from "@/features/ownership/setup-page";
import { ignoredWhenInvalid } from "@/lib/ignored-when-invalid";

const SetupSearch = Schema.Struct({
  token: ignoredWhenInvalid(Schema.String),
  error: ignoredWhenInvalid(Schema.String),
});

export const Route = createFileRoute("/setup")({
  validateSearch: Schema.toStandardSchemaV1(SetupSearch),
  head: () => ({ meta: [{ name: "referrer", content: "no-referrer" }] }),
  component: Setup,
});

function Setup() {
  const { token, error } = Route.useSearch();

  return (
    <SetupPage
      token={Option.fromUndefinedOr(token)}
      error={Option.map(Option.fromUndefinedOr(error), joinErrorOf)}
    />
  );
}
