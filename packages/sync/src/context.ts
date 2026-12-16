import type { Context } from "effect";
import type { Access } from "./access/access.ts";

export type SyncContext =
  | { readonly location: "client"; readonly userID: string }
  | {
      readonly location: "server";
      readonly userID: string;
      readonly access: Access;
      readonly effectContext?: Context.Context<never>;
      readonly signal?: AbortSignal;
    };

export type ServerSyncContext = Extract<SyncContext, { readonly location: "server" }>;
