import { Layer } from "effect";

import { Database } from "@cs-grenade/db";

import { AppOrigin, ZeroApiKey } from "@/config";
import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { InviteRepository } from "@/features/invites/invites";
import { MediaRecords } from "@/features/media/media-records";
import { Ownership } from "@/features/ownership/ownership";

const AuthForRequest = Auth.layer.pipe(Layer.provide(AppOrigin.layer));

export const InviteServices = InviteRepository.layer.pipe(Layer.provide(Database.layer));
export const OwnershipServices = Ownership.layer.pipe(Layer.provide(Database.layer));
export const AuthServices = AuthForRequest.pipe(Layer.provide(Database.layer));
export const QueryServices = Layer.mergeAll(
  AuthForRequest,
  MemberAccess.layer,
  ZeroApiKey.layer,
).pipe(Layer.provide(Database.layer));
export const MutationServices = Layer.merge(AuthForRequest, ZeroApiKey.layer).pipe(
  Layer.provideMerge(Database.layer),
);
export const MediaServices = Layer.mergeAll(
  AuthForRequest,
  MemberAccess.layer,
  MediaRecords.layer,
).pipe(Layer.provide(Database.layer));
