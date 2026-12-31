import { Schema } from "effect";

export const HexColor = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/));
