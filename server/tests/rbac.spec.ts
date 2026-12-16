import { describe, expect, it } from "vitest";
import { isProviderRole } from "../src/lib/tenant";
import { passwordSchema } from "../src/lib/password";

describe("RBAC and Password Policy", () => {
  it("recognizes only explicit provider roles", () => {
    expect(isProviderRole("INSTITUTION_ADMIN")).toBe(true);
    expect(isProviderRole("LAB_MANAGER")).toBe(true);
    expect(isProviderRole("OPERATOR")).toBe(true);
    expect(isProviderRole("FACULTY")).toBe(false);
    expect(isProviderRole("RESEARCHER")).toBe(false);
    expect(isProviderRole("INDUSTRY_BUYER")).toBe(false);
  });

  it("enforces the strong password policy for admin-created users", () => {
    expect(passwordSchema.safeParse("weak").success).toBe(false);
    expect(passwordSchema.safeParse("StrongPassword1").success).toBe(true);
  });
});
