import type { Access } from "../access/access.ts";

import { can } from "../access/access.ts";

export const canRevokeInvite = (
  access: Access,
  { createdById }: { readonly createdById: string },
): boolean => createdById === access.userId || can(access, "invite.delete");
