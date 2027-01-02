// Zero's package exports no schema for its wire errors: @rocicorp/zero/package.json
import { errorMessageSchema } from "../node_modules/@rocicorp/zero/out/zero-protocol/src/error.js";

export const zeroErrorOf = (message: string) => errorMessageSchema.parse(JSON.parse(message));
