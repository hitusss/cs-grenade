import { Effect } from "effect";

export const clientClosedRequest = 499;

const clientClosed = (signal: AbortSignal) =>
  Effect.callback<Response>((resume) => {
    const answer = () =>
      resume(Effect.sync(() => new Response(null, { status: clientClosedRequest })));
    if (signal.aborted) {
      return answer();
    }

    signal.addEventListener("abort", answer, { once: true });

    return Effect.sync(() => signal.removeEventListener("abort", answer));
  });

export const stopOnDisconnect =
  ({ signal }: { readonly signal: AbortSignal }) =>
  <E, R>(respond: Effect.Effect<Response, E, R>) =>
    Effect.raceFirst(respond, clientClosed(signal));
