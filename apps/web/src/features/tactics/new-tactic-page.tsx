import { Option } from "effect";

import { can } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { creating } from "./tactic-editing";
import { TacticEditor } from "./tactic-editor";

export function NewTacticPage() {
  const access = useAccess();

  if (!can(access, "tactic.create")) {
    return <RestrictedPage title="Add Tactic" action="add Tactics" />;
  }

  return <TacticEditor initial={creating} current={Option.none()} />;
}
