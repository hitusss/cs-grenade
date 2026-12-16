import type { Effect, Schema } from "effect";
import type { UploadError } from "./upload-media";
import type { MutationError } from "@/features/sync/mutation";
import type { ApiClient } from "@/lib/api";

import { Cause, Exit, Option } from "effect";
import { useLayoutEffect, useRef, useState } from "react";

import { runtime } from "@/lib/api";
import { uploadErrorMessage } from "./upload-media";

type SaveError = MutationError | Schema.SchemaError | UploadError;

const saveErrorMessage = (error: SaveError) => {
  switch (error._tag) {
    case "MutationSubmissionError":
    case "MutationClientError":
    case "MutationServerError":
    case "MutationTransportError":
      return error.message;
    case "SchemaError":
      return "Check the form and try again.";
    default:
      return uploadErrorMessage(error);
  }
};

export function useSaveForm(fallback: string) {
  const [saveError, setSaveError] = useState<string>();
  const session = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    return () => {
      session.current = null;
      controller.abort();
    };
  }, []);

  const save = async (workflow: Effect.Effect<void, SaveError, ApiClient>, onSaved: () => void) => {
    const signal = session.current?.signal;
    if (!signal) return;
    setSaveError(undefined);
    const exit = await runtime.runPromiseExit(workflow, { signal });
    if (signal.aborted) return;
    if (Exit.isSuccess(exit)) return onSaved();
    const error = Cause.findErrorOption(exit.cause);
    setSaveError(Option.isSome(error) ? saveErrorMessage(error.value) : fallback);
  };
  return { save, saveError };
}
