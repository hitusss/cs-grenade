import { Config, ConfigProvider, Schema, Struct } from "effect";

const Dataset = Schema.Struct({ name: Schema.NonEmptyString, url: Schema.URLFromString });

const Axiom = Schema.Struct({
  stage: Schema.NonEmptyString,
  traceRatio: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  logs: Dataset,
  traces: Dataset,
  metrics: Dataset,
});
export interface Axiom extends Schema.Schema.Type<typeof Axiom> {}

const Settings = Schema.Struct({
  CF_VERSION_METADATA: Schema.optionalKey(Schema.Struct({ id: Schema.String })),
  AXIOM: Schema.optionalKey(Axiom),
  AXIOM_INGEST_TOKEN: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
});
export interface TelemetryBindings extends Schema.Codec.Encoded<typeof Settings> {}

const settings = Config.schema(Settings);
const keys = Struct.keys(Settings.fields);

export const telemetryConfig = (bindings: TelemetryBindings) =>
  settings.parse(ConfigProvider.fromUnknown(Struct.pick(bindings, keys)));
