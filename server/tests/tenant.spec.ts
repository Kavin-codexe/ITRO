import { describe, expect, it } from "vitest";
import { isProviderRole } from "../src/lib/tenant";

describe("provider role scope", () => {
  it.each(["INSTITUTION_ADMIN", "LAB_MANAGER", "OPERATOR"] as const)(
    "allows %s as an institution-side provider",
    (role) => {
      expect(isProviderRole(role)).toBe(true);
    },
  );

  it.each(["FACULTY", "RESEARCHER", "INDUSTRY_BUYER", "SUPER_ADMIN"] as const)(
    "does not classify %s as an institution-side provider",
    (role) => {
      expect(isProviderRole(role)).toBe(false);
    },
  );
});
