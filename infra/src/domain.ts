import * as Alchemy from "alchemy";
import * as Interaction from "alchemy/Interaction";
import * as Provider from "alchemy/Provider";
import { Config, Effect, Option, Result, Schema, String } from "effect";

import { savedAnswer } from "./saved-answer.ts";
import { isLocalRun } from "./stage.ts";

const domainId = "Domain";

const hostnamePattern =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

const Hostname = Schema.String.check(
  Schema.isPattern(hostnamePattern, {
    message:
      "The domain is not a lowercase hostname. Enter it without https:// or a path, like cs-grenade.example.com.",
  }),
);

const DomainAnswer = Schema.Struct({ domain: Schema.NullOr(Hostname) });
type DomainAnswer = typeof DomainAnswer.Type;

type SavedDomain = Alchemy.Resource<"CSGrenade.Domain", DomainAnswer, DomainAnswer>;

const SavedDomain = Alchemy.Resource<SavedDomain>("CSGrenade.Domain");

export const DomainProvider = Provider.succeed(SavedDomain, {
  reconcile: ({ news }) => Effect.succeed({ domain: news.domain }),
  read: ({ output }) => Effect.succeed(output),
  delete: () => Effect.void,
  list: () => Effect.succeed([]),
});

const problemWith = (answer: string) => {
  const domain = String.trim(answer);
  if (String.isEmpty(domain)) {
    return undefined;
  }

  return Result.match(Schema.decodeResult(Hostname)(domain), {
    onFailure: ({ message }) => message,
    onSuccess: () => undefined,
  });
};

const askForDomain = Interaction.text({
  message: "Which domain should the app use? Leave empty to use the workers.dev address.",
  description:
    "Its zone must be active in this Cloudflare account. To change the domain later, deploy once with APP_DOMAIN set.",
  placeholder: "cs-grenade.example.com",
  layout: "stacked",
  validate: problemWith,
}).pipe(
  Effect.map((answer) => Option.some(Option.liftPredicate(String.trim(answer), String.isNonEmpty))),
  Effect.catchTags({
    NonInteractiveTerminal: () => Effect.succeedNone,
    // A stack can only fail with ConfigError; Alchemy reports this defect as a cancelled deploy.
    TerminalCancelled: Effect.die,
  }),
);

const configuredDomain = Config.option(
  Config.schema(Schema.Union([Schema.Literal("none"), Hostname]), "APP_DOMAIN"),
);

const chosenDomain = Effect.gen(function* () {
  const configured = yield* configuredDomain;
  if (Option.isSome(configured)) {
    return Option.some(Option.filter(configured, (domain) => domain !== "none"));
  }

  const saved = yield* savedAnswer(domainId, DomainAnswer);
  if (Option.isSome(saved)) {
    return Option.some(Option.fromNullishOr(saved.value.domain));
  }

  return yield* askForDomain;
});

export const stageDomain = Effect.gen(function* () {
  const local = yield* isLocalRun;
  if (local) {
    return Option.none();
  }

  const chosen = yield* chosenDomain;
  if (Option.isSome(chosen)) {
    yield* SavedDomain(domainId, { domain: Option.getOrNull(chosen.value) });
  }

  return Option.flatten(chosen);
});
