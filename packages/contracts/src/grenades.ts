import { Schema } from "effect";

export const grenades = ["smoke", "flash", "molotov", "he"] as const;
export const Grenade = Schema.Literals(grenades);
export type Grenade = typeof Grenade.Type;
