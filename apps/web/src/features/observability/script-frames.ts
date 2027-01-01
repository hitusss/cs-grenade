import { Array, Option, pipe, Schema, String } from "effect";

import { maxExceptionFrames, ScriptFrame } from "@cs-grenade/contracts/observability";

const decodeFrame = Schema.decodeUnknownOption(ScriptFrame);

export const scriptFramesOf = (
  error: unknown,
  { origin }: { readonly origin: string },
): ReadonlyArray<ScriptFrame> => {
  const stack = error instanceof Error ? (error.stack ?? "") : "";

  return pipe(
    stack.split(`${origin}/assets/`),
    Array.drop(1),
    Array.map((location) =>
      pipe(
        String.match(location, /^[^\s)]+/),
        Option.flatMap(([frame]) => decodeFrame(frame)),
      ),
    ),
    Array.getSomes,
    Array.take(maxExceptionFrames),
  );
};
