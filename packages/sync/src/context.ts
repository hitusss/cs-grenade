import type { UserId } from "@cs-grenade/contracts/auth";
import type { Context } from "effect";
import type { Access } from "./access/access.ts";

export interface ServerSyncContext {
  readonly location: "server";
  readonly userId: UserId;
  readonly access: Access;
  readonly effectContext?: Context.Context<never>;
  readonly signal?: AbortSignal;
}

export interface ClientSyncContext {
  readonly location: "client";
  readonly userId: string;
}

export type SyncContext = ClientSyncContext | ServerSyncContext;
