import type { Role } from "@cs-grenade/sync";

import { Array, Option, Order, pipe } from "effect";

export const assignedRolesOf = (assignments: ReadonlyArray<{ readonly role: Role | undefined }>) =>
  pipe(
    assignments,
    Array.map(({ role }) => Option.fromNullishOr(role)),
    Array.getSomes,
    Array.sortWith((role) => role.rank, Order.flip(Order.Number)),
  );
