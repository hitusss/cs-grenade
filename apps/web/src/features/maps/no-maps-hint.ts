import type { Access } from "@cs-grenade/sync";

import { can } from "@cs-grenade/sync";

export const noMapsHintOf = (
  access: Access,
  { adding }: { readonly adding: "a Grenade Lineup" | "a Tactic" },
): string =>
  can(access, "map.create")
    ? `Add a Map before adding ${adding}.`
    : "There are no Maps yet. Ask a Member who can add Maps to add one.";
