import { Match, Option } from "effect";

const formatTacticLoss = (tacticCount: number): string =>
  Match.value(tacticCount).pipe(
    Match.when(0, () => "No Tactic uses it."),
    Match.when(1, () => "1 Tactic uses it and will lose it."),
    Match.orElse((count) => `${count} Tactics use it and will lose it.`),
  );

export const formatGrenadeLineupDeletion = (tacticCount: Option.Option<number>): string => {
  const tacticLoss = Option.match(tacticCount, {
    onNone: () => "Tactics that use it will lose it.",
    onSome: formatTacticLoss,
  });

  return `Its images and video are deleted with it, and so is its Landing Spot if no other Grenade Lineup uses it. ${tacticLoss} This can't be undone.`;
};
