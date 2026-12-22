import { Effect, Exit, Option, Result, Schema } from "effect";
import { useEffect, useRef, useState } from "react";

import { picked, type MediaChoice } from "./media-choice";

export const mediaConversion = <E>(error: Schema.Schema<E>) =>
  Schema.TaggedUnion({
    Idle: {},
    Converting: { progress: Schema.Finite },
    Failed: { error },
    Interrupted: {},
  });

type MediaConversionPhases<E> = ReturnType<typeof mediaConversion<E>>;
type MediaConversion<E> = MediaConversionPhases<E>["Type"];

export function useMediaConversion<E>({
  phases,
  convert,
  onChange,
  onConvertingChange,
}: {
  phases: MediaConversionPhases<E>;
  convert: (file: File, onProgress: (done: number) => void) => Effect.Effect<Uint8Array, E>;
  onChange: (choice: Option.Option<MediaChoice>) => void;
  onConvertingChange: (converting: boolean) => void;
}) {
  const conversion = useRef<AbortController | null>(null);
  const [state, setState] = useState<MediaConversion<E>>(() => phases.cases.Idle.make({}));
  const converting = phases.guards.Converting(state);

  useEffect(() => () => conversion.current?.abort(), []);

  useEffect(() => {
    if (!converting) {
      return;
    }

    onConvertingChange(true);

    return () => onConvertingChange(false);
  }, [converting, onConvertingChange]);

  const pick = async (file: File) => {
    conversion.current?.abort();
    const controller = new AbortController();
    conversion.current = controller;
    setState(phases.cases.Converting.make({ progress: 0 }));
    const exit = await Effect.runPromiseExit(
      Effect.result(
        convert(file, (progress) => {
          if (!controller.signal.aborted) {
            setState(phases.cases.Converting.make({ progress }));
          }
        }),
      ),
      { signal: controller.signal },
    );
    if (controller.signal.aborted) {
      return;
    }

    conversion.current = null;
    if (Exit.isFailure(exit)) {
      setState(phases.cases.Interrupted.make({}));
    } else if (Result.isFailure(exit.value)) {
      setState(phases.cases.Failed.make({ error: exit.value.failure }));
    } else {
      setState(phases.cases.Idle.make({}));
      onChange(Option.some(picked(exit.value.success)));
    }
  };

  const cancel = () => {
    conversion.current?.abort();
    conversion.current = null;
    setState(phases.cases.Idle.make({}));
  };

  return { conversion: state, pick, cancel };
}
