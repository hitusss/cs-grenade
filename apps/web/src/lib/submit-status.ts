import { Schema } from "effect";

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
