import { expect, test } from "vite-plus/test";

import { formatAirTime } from "@/features/grenade-lineups/labels";

test("a very short Air Time never reads as no time at all", () => {
  expect(formatAirTime(0.04)).toBe("<0.1 s");
  expect(formatAirTime(0.1)).toBe("0.1 s");
  expect(formatAirTime(2)).toBe("2 s");
});
