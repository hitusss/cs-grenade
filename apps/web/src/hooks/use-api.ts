import { Cause, Effect, Exit, Schema } from "effect";
import { useEffect, useRef, useState } from "react";

import { ApiClient, runtime } from "@/lib/api";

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
  dependencies: ReadonlyArray<unknown>,
): ApiResult<A, E>;
export function useApi(
  call: (api: ApiClient["Service"]) => Effect.Effect<unknown, unknown>,
  dependencies: ReadonlyArray<unknown>,
): ApiResult<unknown, unknown> {
  const [result, setResult] = useState<ApiResult<unknown, unknown>>(() =>
    ApiResult.cases.Loading.make({}),
  );
  const latestCall = useRef(call);
  latestCall.current = call;

  useEffect(() => {
    const call = latestCall.current;
    const abort = new AbortController();

    setResult(ApiResult.cases.Loading.make({}));
    void runtime.runPromiseExit(ApiClient.use(call), { signal: abort.signal }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        setResult(ApiResult.cases.Success.make({ value: exit.value }));
      } else if (!Cause.hasInterruptsOnly(exit.cause)) {
        setResult(ApiResult.cases.Failure.make({ error: Cause.findErrorOption(exit.cause) }));
      }
    });

    return () => abort.abort();
  }, dependencies);

  return result;
}
