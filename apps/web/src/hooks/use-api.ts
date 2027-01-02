import type { Effect } from "effect";
import type { ApiClient } from "@/lib/api";

import { Cause, Exit, Schema } from "effect";
import { useEffect, useEffectEvent, useState } from "react";

import { callApi, runtime } from "@/lib/api";

const apiResult = <A, E>(value: Schema.Schema<A>, error: Schema.Schema<E>) =>
  Schema.TaggedUnion({
    Loading: {},
    Success: { value },
    Failure: { error: Schema.Option(error) },
  });

export const ApiResult = apiResult(Schema.Unknown, Schema.Unknown);

export type ApiResult<A, E> = Schema.Schema.Type<ReturnType<typeof apiResult<A, E>>>;

export function useApi<A, E>(
  call: (api: ApiClient["Service"]) => Effect.Effect<A, E>,
  key?: string,
): ApiResult<A, E>;

export function useApi(
  call: (api: ApiClient["Service"]) => Effect.Effect<unknown, unknown>,
  key?: string,
): ApiResult<unknown, unknown> {
  const [result, setResult] = useState<ApiResult<unknown, unknown>>(() =>
    ApiResult.cases.Loading.make({}),
  );
  const request = useEffectEvent(() => callApi(call));

  useEffect(() => {
    const abort = new AbortController();

    setResult(ApiResult.cases.Loading.make({}));
    void runtime.runPromiseExit(request(), { signal: abort.signal }).then((exit) => {
      if (abort.signal.aborted) {
        return;
      }

      setResult(
        Exit.isSuccess(exit)
          ? ApiResult.cases.Success.make({ value: exit.value })
          : ApiResult.cases.Failure.make({ error: Cause.findErrorOption(exit.cause) }),
      );
    });

    return () => abort.abort();
  }, [key]);

  return result;
}
