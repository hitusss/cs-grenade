import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export const secretsMatch = (given: string, expected: string): boolean =>
  timingSafeEqual(sha256(given), sha256(expected));
