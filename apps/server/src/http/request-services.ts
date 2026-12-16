import { Layer } from "effect";

import { Database } from "@cs-grenade/db";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { InviteRepository } from "@/features/invites/invites";
import { MediaRecords } from "@/features/media/media-records";
import { Ownership } from "@/features/ownership/ownership";

export const InviteServices = InviteRepository.layer.pipe(Layer.provide(Database.layer));
export const OwnershipServices = Ownership.layer.pipe(Layer.provide(Database.layer));
export const AuthServices = Auth.layer.pipe(Layer.provide(Database.layer));
export const QueryServices = Layer.merge(Auth.layer, MemberAccess.layer).pipe(
  Layer.provide(Database.layer),
);
export const MutationServices = Auth.layer.pipe(Layer.provideMerge(Database.layer));
export const MediaServices = Layer.mergeAll(
  Auth.layer,
  MemberAccess.layer,
  MediaRecords.layer,
).pipe(Layer.provide(Database.layer));
