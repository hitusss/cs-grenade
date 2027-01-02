import type { Rejection } from "@cs-grenade/sync";
import type { MutatorResult, MutatorResultDetails, QueryResultDetails } from "@rocicorp/zero";

import { Deferred, Effect } from "effect";
import { useSyncExternalStore } from "react";
import { beforeEach, vi } from "vite-plus/test";

interface Shown {
  readonly results: globalThis.Record<string, unknown>;
  readonly details: globalThis.Record<string, QueryResultDetails>;
}

interface Request {
  readonly query: { readonly queryName: string };
  readonly args?: unknown;
}

const nothingShown: Shown = { results: {}, details: {} };

const listeners = new globalThis.Set<() => void>();
let shown = nothingShown;

const update = (next: Shown) => {
  shown = next;
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};

const succeed = (): MutatorResult => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve({ type: "success" }),
});

export const zero = {
  mutate: vi.fn<(request: unknown) => MutatorResult>(succeed),
  connection: { connect: vi.fn(async (_options?: { readonly auth: string }) => {}) },
  onQuery: vi.fn<(request: Request) => void>(),
  show: (results: globalThis.Record<string, unknown>) =>
    update({ ...shown, results: { ...shown.results, ...results } }),
  setDetails: (details: globalThis.Record<string, QueryResultDetails>) =>
    update({ ...shown, details: { ...shown.details, ...details } }),
};

const refusalOf = (rejection: Rejection): MutatorResultDetails => ({
  type: "error",
  error: { type: "app", message: "", details: rejection },
});

export const refusedMutation = (rejection: Rejection): MutatorResult => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve(refusalOf(rejection)),
});

export const heldMutation = () => {
  const answer = Deferred.makeUnsafe<MutatorResultDetails>();
  const settle = (details: MutatorResultDetails) =>
    Effect.runPromise(Deferred.succeed(answer, details));

  const result: MutatorResult = {
    client: Promise.resolve({ type: "success" }),
    server: Effect.runPromise(Deferred.await(answer)),
  };

  return {
    result,
    confirm: () => settle({ type: "success" }),
    refuse: (rejection: Rejection) => settle(refusalOf(rejection)),
  };
};

export const failedQuery = (retry: () => void = () => {}): QueryResultDetails => ({
  type: "error",
  retry,
  // Zero still requires this deprecated field: see QueryErrorDetails in @rocicorp/zero/out/zero-client/src/types/query-result.d.ts.
  // oxlint-disable-next-line typescript/no-deprecated
  refetch: retry,
  error: { type: "app", message: "" },
});

export function useZero() {
  return zero;
}

export function useQuery(request: Request | false) {
  const { results, details } = useSyncExternalStore(subscribe, () => shown);
  if (!request) {
    return [undefined, { type: "unknown" }];
  }

  const { queryName } = request.query;
  if (!(queryName in results)) {
    throw new Error(`The test shows no result for ${queryName}. Add one with zero.show.`);
  }

  zero.onQuery(request);

  return [results[queryName], details[queryName] ?? { type: "complete" }];
}

beforeEach(() => {
  shown = nothingShown;
  zero.mutate.mockReset().mockImplementation(succeed);
  zero.connection.connect.mockClear();
  zero.onQuery.mockReset();
});
