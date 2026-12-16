import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import {
  getDemoUsersPassword,
  seedDemoUsers,
  type DemoUserSeedTransaction,
  type DemoUserTransaction,
} from "../src/seedDemoUsers";

describe("development demo-user seeding", () => {
  it("is disabled unless explicitly enabled", () => {
    expect(getDemoUsersPassword({ NODE_ENV: "development" })).toBeUndefined();
  });

  it("requires a valid password and development mode when enabled", () => {
    expect(() => getDemoUsersPassword({
      NODE_ENV: "development",
      SEED_DEMO_USERS: "true",
    })).toThrow("DEMO_USERS_PASSWORD");

    expect(() => getDemoUsersPassword({
      NODE_ENV: "development",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "Rix@12345",
    })).toThrow("DEMO_USERS_PASSWORD");

    expect(() => getDemoUsersPassword({
      NODE_ENV: "production",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    })).toThrow("only be seeded when NODE_ENV=development");

    expect(() => getDemoUsersPassword({
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    })).toThrow("only be seeded when NODE_ENV=development");

    expect(getDemoUsersPassword({
      NODE_ENV: "development",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    })).toBe("DemoPassword1");
  });

  it("upserts all five roles with one institution and restores the configured password", async () => {
    const institutionUpsert = vi.fn(async (_args: Prisma.InstitutionUpsertArgs) => ({
      id: "demo-institution",
    }));
    const userUpsert = vi.fn(async (_args: Prisma.UserUpsertArgs) => undefined);
    const transactionState: DemoUserSeedTransaction = {
      institution: { upsert: institutionUpsert },
      user: { upsert: userUpsert },
    };
    const transaction: DemoUserTransaction = <T>(
      callback: (tx: DemoUserSeedTransaction) => Promise<T>,
    ) => callback(transactionState);
    const hash = vi.fn(async (password: string) => `hash:${password}`);

    const environment = {
      NODE_ENV: "development",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    };
    await seedDemoUsers(environment, { transaction, hash });
    await seedDemoUsers(environment, { transaction, hash });

    expect(institutionUpsert).toHaveBeenCalledTimes(2);
    expect(userUpsert).toHaveBeenCalledTimes(10);
    expect(hash).toHaveBeenCalledTimes(10);

    const firstSeedCalls = userUpsert.mock.calls.slice(0, 5).map(([args]) => args);
    expect(firstSeedCalls.map(({ where }) => where.email)).toEqual([
      "super@rix.local",
      "admin@northgate.rix.local",
      "labmgr@northgate.rix.local",
      "operator@northgate.rix.local",
      "buyer@meridian.rix.local",
    ]);
    expect(firstSeedCalls.map(({ create }) => create.role)).toEqual([
      "SUPER_ADMIN",
      "INSTITUTION_ADMIN",
      "LAB_MANAGER",
      "OPERATOR",
      "INDUSTRY_BUYER",
    ]);
    expect(firstSeedCalls.slice(1, 4).map(({ create }) => create.institutionId))
      .toEqual(["demo-institution", "demo-institution", "demo-institution"]);
    expect(firstSeedCalls[4].create.institutionId).toBeNull();
    expect(firstSeedCalls.every(({ create }) => create.passwordHash === "hash:DemoPassword1")).toBe(true);
    expect(firstSeedCalls.every(({ update }) => update.authTokenVersion.increment === 1)).toBe(true);
  });

  it("uses the configured password for each account", async () => {
    const userUpsert = vi.fn(async (_args: Prisma.UserUpsertArgs) => undefined);
    const transactionState: DemoUserSeedTransaction = {
      institution: {
        upsert: vi.fn(async () => ({ id: "demo-institution" })),
      },
      user: { upsert: userUpsert },
    };
    const transaction: DemoUserTransaction = <T>(
      callback: (tx: DemoUserSeedTransaction) => Promise<T>,
    ) => callback(transactionState);
    const hash = vi.fn(async (password: string) => `hash:${password}`);
    const environment = {
      NODE_ENV: "development",
      SEED_DEMO_USERS: "true",
      SUPERADMIN_INITIAL_PASSWORD: "SuperAdminPassword1",
      DEMO_INSTITUTION_ADMIN_PASSWORD: "InstitutionAdminPassword1",
      DEMO_LAB_MANAGER_PASSWORD: "LabManagerPassword1",
      DEMO_OPERATOR_PASSWORD: "OperatorPassword1",
      DEMO_INDUSTRY_BUYER_PASSWORD: "IndustryBuyerPassword1",
    };

    expect(getDemoUsersPassword(environment)).toBe("SuperAdminPassword1");
    await seedDemoUsers(environment, { transaction, hash });

    const calls = userUpsert.mock.calls.map(([args]) => args);
    expect(calls.map(({ create }) => create.passwordHash)).toEqual([
      "hash:SuperAdminPassword1",
      "hash:InstitutionAdminPassword1",
      "hash:LabManagerPassword1",
      "hash:OperatorPassword1",
      "hash:IndustryBuyerPassword1",
    ]);
  });

  it("refuses to seed demo users when the configured Neon branch is production", () => {
    expect(() => getDemoUsersPassword({
      NODE_ENV: "development",
      NEON_BRANCH: "production",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    })).toThrow("NEON_BRANCH identifies production");
  });

  it("does not allow direct seeding without the explicit development opt-in", async () => {
    const transaction = vi.fn<DemoUserTransaction>();
    await expect(seedDemoUsers({
      NODE_ENV: "production",
      SEED_DEMO_USERS: "true",
      DEMO_USERS_PASSWORD: "DemoPassword1",
    }, { transaction })).rejects.toThrow("only be seeded when NODE_ENV=development");
    expect(transaction).not.toHaveBeenCalled();
  });
});
