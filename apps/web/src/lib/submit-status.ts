import { Option, Schema } from "effect";

export const SubmitStatus = Schema.TaggedUnion({
  Idle: {},
  Submitting: {},
  Failed: { message: Schema.String },
});
export type SubmitStatus = typeof SubmitStatus.Type;
export type SubmitFailed = typeof SubmitStatus.cases.Failed.Type;

export const submitIdle = SubmitStatus.cases.Idle.make({});

export const submitting = SubmitStatus.cases.Submitting.make({});

export const submitFailed = (message: string) => SubmitStatus.cases.Failed.make({ message });

export const saveLabelOf = (saveStatus: SubmitStatus, idleLabel: string) =>
  SubmitStatus.guards.Submitting(saveStatus) ? "Saving…" : idleLabel;

export const conflictFailureOf = ({
  saveStatus,
  conflict,
}: {
  readonly saveStatus: SubmitStatus;
  readonly conflict: Option.Option<string>;
}): Option.Option<SubmitFailed> =>
  SubmitStatus.guards.Submitting(saveStatus) ? Option.none() : Option.map(conflict, submitFailed);
