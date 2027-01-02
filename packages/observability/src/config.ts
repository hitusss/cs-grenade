import { Config, ConfigProvider, Schema, Struct } from "effect";

const Dataset = Schema.Struct({ name: Schema.NonEmptyString, url: Schema.URLFromString });

export const TraceRatio = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

const Axiom = Schema.Struct({
  stage: Schema.NonEmptyString,
  traceRatio: TraceRatio,
  logs: Dataset,
  traces: Dataset,
  metrics: Dataset,
});
export type Axiom = typeof Axiom.Type;

const Settings = Schema.Struct({
  CF_VERSION_METADATA: Schema.optionalKey(Schema.Struct({ id: Schema.String })),
  AXIOM: Schema.optionalKey(Axiom),
  AXIOM_INGEST_TOKEN: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
});

export interface TelemetryBindings extends Schema.Codec.Encoded<typeof Settings> {}

export const telemetrySettings = Config.schema(Settings);

export const telemetryKeys = Struct.keys(Settings.fields);

export const telemetryConfig = (bindings: TelemetryBindings) =>
  telemetrySettings.parse(ConfigProvider.fromUnknown(Struct.pick(bindings, telemetryKeys)));
