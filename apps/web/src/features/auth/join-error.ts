import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { AdmissionError } from "@cs-grenade/contracts";

const isAdmissionError = Schema.is(AdmissionError);

export const JoinError = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Union([AdmissionError, Schema.Literal("UNKNOWN")]),
    SchemaTransformation.transform({
      decode: (code) => (isAdmissionError(code) ? code : "UNKNOWN"),
      encode: (error) => error,
    }),
  ),
);
export type JoinError = typeof JoinError.Type;
