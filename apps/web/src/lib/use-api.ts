import { Cause, Effect, Exit, Option } from "effect";
import { useEffect, useRef, useState } from "react";

import { ApiClient, runtime } from "./api";

export type ApiResult<A, E> =
  | { readonly status: "loading" }
  | { readonly status: "success"; readonly value: A }
  | { readonly status: "failure"; readonly error: E | undefined };

export function useApi<A, E>(
  call: (api: ApiClient["Service"]) => Effect.Effect<A, E>,
  deps: ReadonlyArray<unknown>,
): ApiResult<A, E> {
  const [result, setResult] = useState<ApiResult<A, E>>({ status: "loading" });
  const latestCall = useRef(call);
  latestCall.current = call;
  useEffect(() => {
    const call = latestCall.current;
    const abort = new AbortController();
    setResult({ status: "loading" });
    void runtime.runPromiseExit(ApiClient.use(call), { signal: abort.signal }).then((exit) => {
      if (Exit.isSuccess(exit)) return setResult({ status: "success", value: exit.value });
      if (Cause.hasInterruptsOnly(exit.cause)) return;
      setResult({
        status: "failure",
        error: Option.getOrUndefined(Cause.findErrorOption(exit.cause)),
      });
    });
    return () => abort.abort();
  }, deps);
  return result;
}
