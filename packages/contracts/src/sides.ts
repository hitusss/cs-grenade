import { Schema } from "effect";

export const sides = ["any", "ct", "t"] as const;
export const Side = Schema.Literals(sides);
export type Side = typeof Side.Type;
