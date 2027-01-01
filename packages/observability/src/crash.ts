import { Array, Option, pipe, String } from "effect";

export const crashFields = {
  name: "error.name",
  frames: "error.frames",
} as const;

const maxFrames = 8;

const errorName = /^[A-Za-z][A-Za-z0-9]{0,60}$/;
const stackFrame = /^at (?:[\w$.<>#[\] ]{1,120} \()?[\w$./:@-]{1,200}:\d+:\d+\)?$/;

const traceOf = ({ stack = "", message }: Error) =>
  stack.includes(message) ? stack.slice(stack.indexOf(message) + message.length) : stack;

const framesOf = (error: Error) =>
  pipe(
    traceOf(error).split("\n"),
    Array.map(String.trim),
    Array.filter((line) => stackFrame.test(line)),
    Array.take(maxFrames),
  );

export const crashAttributesOf = (error: unknown): globalThis.Record<string, string> => {
  if (!(error instanceof Error)) {
    return {};
  }

  const name = Option.liftPredicate(error.name, (value) => errorName.test(value));

  return {
    [crashFields.name]: Option.getOrElse(name, () => "Error"),
    [crashFields.frames]: Array.join(framesOf(error), "\n"),
  };
};
