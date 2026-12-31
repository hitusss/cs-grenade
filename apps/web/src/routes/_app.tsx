import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

import { AppLayout } from "@/features/shell/app-layout";
import { ignoredWhenInvalid } from "@/lib/ignored-when-invalid";

const AppSearch = Schema.Struct({
  signIn: ignoredWhenInvalid(Schema.Literal("failed")),
});

export const Route = createFileRoute("/_app")({
  validateSearch: Schema.toStandardSchemaV1(AppSearch),
  component: App,
});

function App() {
  const { signIn } = Route.useSearch();

  return <AppLayout signInFailed={signIn === "failed"} />;
}
