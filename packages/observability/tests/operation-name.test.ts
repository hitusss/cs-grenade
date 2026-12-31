import { expect, test } from "vite-plus/test";

import { isOperationName } from "../src/operation-name.ts";

test.each(["Maps.saveRadars", "Admission.getOAuthState", "ZeroCache.probe"])(
  "the span name %s is exported",
  (name) => {
    expect(isOperationName(name)).toBe(true);
  },
);

test.each([
  "GET /api/media/AbCdEf",
  "http.server GET",
  "sql.execute",
  "Maps.",
  "Maps.save radars",
  "Maps.lookup.AbCdEf",
  "Maps.lookup1234",
  "Member@example.com",
  "Maps.lookup\nprivate",
])("a span name that could carry data stays out of telemetry: %j", (name) => {
  expect(isOperationName(name)).toBe(false);
});
