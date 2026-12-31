import { expect, test } from "vite-plus/test";

import { telemetry } from "@/observability";

test("a failure while someone joins keeps its category in telemetry", () => {
  expect(telemetry.errorCategory("AdmissionPersistenceError")).toBe("database");
  expect(telemetry.errorCategory("OAuthStateError")).toBe("auth");
  expect(telemetry.errorCategory("MissingSignupTransaction")).toBe("auth");
  expect(telemetry.errorCategory("InvalidSignupAccount")).toBe("auth");
});
