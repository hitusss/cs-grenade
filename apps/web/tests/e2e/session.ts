export const sessionEndpoint = "**/api/auth/get-session";

const user = {
  id: "user-1",
  name: "Alex Example",
  email: "alex@example.com",
  emailVerified: true,
  image: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export const signedInSession = {
  user,
  session: {
    id: "session-1",
    userId: user.id,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2099-01-08T00:00:00.000Z",
  },
};
