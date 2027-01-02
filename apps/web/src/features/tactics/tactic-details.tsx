import type { TacticFields } from "./tactic-form";
import type { Mentions } from "@/components/markdown/mentions";

import { Option } from "effect";

import { MarkdownView } from "@/components/markdown/markdown";
import { AddedBy } from "@/features/members/added-by";
import { sideLabels } from "@/features/sides/labels";

export function TacticDetails({
  tactic,
  mapName,
  createdById,
  mentions,
}: {
  tactic: TacticFields;
  mapName: Option.Option<string>;
  createdById: Option.Option<string>;
  mentions: Mentions;
}) {
  return (
    <>
      <h1 className="text-2xl font-bold wrap-anywhere">{tactic.name}</h1>
      <p className="text-sm font-semibold">
        {Option.isSome(mapName) && `${mapName.value} · `}
        {sideLabels[tactic.side]}
      </p>
      {Option.isSome(createdById) && <AddedBy memberId={createdById.value} />}
      {tactic.description !== "" && (
        <MarkdownView markdown={tactic.description} mentions={mentions} />
      )}
    </>
  );
}
