import * as Alchemy from "alchemy";
import { State } from "alchemy/State";
import { Effect, Option, Schema } from "effect";

const SavedRow = Schema.Struct({ props: Schema.Unknown });

export const findSavedAnswer = Effect.fnUntraced(function* <
  S extends Schema.ConstraintDecoder<unknown>,
>(fqn: string, answer: S) {
  const { name, stage } = yield* Alchemy.Stack;
  const store = yield* Effect.serviceOption(State);
  const openState = yield* Effect.fromOption(store);
  const state = yield* openState;
  const row = yield* state.get({ stack: name, stage, fqn });
  if (row === undefined) {
    return Option.none();
  }

  const { props } = yield* Schema.decodeUnknownEffect(SavedRow)(row);
  const saved = yield* Schema.decodeUnknownEffect(answer)(props);

  return Option.some(saved);
}, Effect.orDie);
