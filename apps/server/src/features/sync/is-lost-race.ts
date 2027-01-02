import { Array, Option, Record } from "effect";

import { errorCodeOf } from "@cs-grenade/observability/error-code";

const lostRaceCodes = {
  deadlockDetected: "40P01",
  foreignKeyViolation: "23503",
  uniqueViolation: "23505",
};

export const isLostRace = (error: unknown) =>
  Option.exists(errorCodeOf(error), (code) => Array.contains(Record.values(lostRaceCodes), code));
