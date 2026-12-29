import { getMutator, isMutator } from "@rocicorp/zero";
import { Option, pipe } from "effect";

import { mutators } from "./mutators.ts";

export const mutatorNameOf = (name: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(getMutator(mutators, name)),
    Option.filter(isMutator),
    Option.map(({ mutatorName }) => mutatorName),
  );
