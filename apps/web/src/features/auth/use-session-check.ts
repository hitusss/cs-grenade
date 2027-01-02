import { Schema } from "effect";

import { authClient } from "./auth-client";

const SessionUser = Schema.Struct({
  id: Schema.String,
  createdAt: Schema.Date,
  updatedAt: Schema.Date,
  email: Schema.String,
  emailVerified: Schema.Boolean,
  name: Schema.String,
  image: Schema.optional(Schema.NullOr(Schema.String)),
});

export const SessionCheck = Schema.TaggedUnion({
  Checking: {},
  SignedIn: { user: SessionUser },
  SignedOut: {},
  Unavailable: {},
});
export type SessionCheck = typeof SessionCheck.Type;

const unauthorized = 401;

const sessionCheckOf = ({
  data,
  error,
  isPending,
}: ReturnType<typeof authClient.useSession>): SessionCheck => {
  if (!error && data?.user) {
    return SessionCheck.cases.SignedIn.make({ user: data.user });
  }

  if (isPending) {
    return SessionCheck.cases.Checking.make({});
  }

  return error && error.status !== unauthorized
    ? SessionCheck.cases.Unavailable.make({})
    : SessionCheck.cases.SignedOut.make({});
};

export function useSessionCheck() {
  const session = authClient.useSession();

  return { sessionCheck: sessionCheckOf(session), refetch: session.refetch };
}
