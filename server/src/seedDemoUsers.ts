import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { passwordSchema } from "./lib/password";
import { hashPassword } from "./lib/tokens";

const demoInstitution = {
  slug: "northgate-demo",
  name: "Northgate Demo Institution",
} as const;

export interface DemoUserSeedTransaction {
  institution: {
    upsert(args: Prisma.InstitutionUpsertArgs): Promise<{ id: string }>;
  };
  user: {
    upsert(args: Prisma.UserUpsertArgs): Promise<unknown>;
  };
}

export type DemoUserTransaction = <T>(
  callback: (transaction: DemoUserSeedTransaction) => Promise<T>,
) => Promise<T>;

interface DemoUserPasswords {
  superAdmin: string;
  institutionAdmin: string;
  labManager: string;
  operator: string;
  industryBuyer: string;
}

function requireDemoPassword(
  accountPassword: string | undefined,
  environmentKey: string,
  sharedPassword: string | undefined,
): string {
  const password = accountPassword || sharedPassword;
  if (!password) {
    throw new Error(`[seed] ${environmentKey} or DEMO_USERS_PASSWORD is required.`);
  }

  if (!passwordSchema.safeParse(password).success) {
    const invalidKey = accountPassword ? environmentKey : "DEMO_USERS_PASSWORD";
    throw new Error(`[seed] ${invalidKey} must be at least 10 characters and include an uppercase letter and a number.`);
  }

  return password;
}

function runDemoUserTransaction<T>(
  callback: (transaction: DemoUserSeedTransaction) => Promise<T>,
): Promise<T> {
  return prisma.$transaction((transaction) => callback(transaction));
}

function getDemoUserPasswords(environment: NodeJS.ProcessEnv): DemoUserPasswords | undefined {
  if (environment.SEED_DEMO_USERS !== "true") return undefined;

  if (environment.NODE_ENV !== "development") {
    throw new Error("[seed] Demo users can only be seeded when NODE_ENV=development.");
  }

  const neonBranch = environment.NEON_BRANCH?.trim().replace(/^["']|["']$/g, "").toLowerCase();
  if (["production", "prod", "main"].includes(neonBranch ?? "")) {
    throw new Error("[seed] Refusing to seed demo users when NEON_BRANCH identifies production.");
  }

  const sharedPassword = environment.DEMO_USERS_PASSWORD;
  return {
    superAdmin: requireDemoPassword(
      environment.SUPERADMIN_INITIAL_PASSWORD,
      "SUPERADMIN_INITIAL_PASSWORD",
      sharedPassword,
    ),
    institutionAdmin: requireDemoPassword(
      environment.DEMO_INSTITUTION_ADMIN_PASSWORD,
      "DEMO_INSTITUTION_ADMIN_PASSWORD",
      sharedPassword,
    ),
    labManager: requireDemoPassword(
      environment.DEMO_LAB_MANAGER_PASSWORD,
      "DEMO_LAB_MANAGER_PASSWORD",
      sharedPassword,
    ),
    operator: requireDemoPassword(
      environment.DEMO_OPERATOR_PASSWORD,
      "DEMO_OPERATOR_PASSWORD",
      sharedPassword,
    ),
    industryBuyer: requireDemoPassword(
      environment.DEMO_INDUSTRY_BUYER_PASSWORD,
      "DEMO_INDUSTRY_BUYER_PASSWORD",
      sharedPassword,
    ),
  };
}

export function getDemoUsersPassword(environment: NodeJS.ProcessEnv): string | undefined {
  return getDemoUserPasswords(environment)?.superAdmin;
}

export async function seedDemoUsers(
  environment: NodeJS.ProcessEnv = process.env,
  dependencies: {
    transaction?: DemoUserTransaction;
    hash?: typeof hashPassword;
  } = {},
): Promise<void> {
  const passwords = getDemoUserPasswords(environment);
  if (!passwords) {
    throw new Error("[seed] Set SEED_DEMO_USERS=true with a development password to seed demo users.");
  }

  const transaction = dependencies.transaction ?? runDemoUserTransaction;
  const hash = dependencies.hash ?? hashPassword;
  const users = [
    {
      email: environment.SEED_SUPERADMIN_EMAIL ?? "super@rix.local",
      name: "Platform Super Admin",
      role: "SUPER_ADMIN",
      institutionId: null,
      orgName: null,
      password: passwords.superAdmin,
    },
    {
      email: "admin@northgate.rix.local",
      name: "Institution Admin",
      role: "INSTITUTION_ADMIN",
      institutionId: null,
      orgName: null,
      password: passwords.institutionAdmin,
    },
    {
      email: "labmgr@northgate.rix.local",
      name: "Lab Manager",
      role: "LAB_MANAGER",
      institutionId: null,
      orgName: null,
      password: passwords.labManager,
    },
    {
      email: "operator@northgate.rix.local",
      name: "Operator",
      role: "OPERATOR",
      institutionId: null,
      orgName: null,
      password: passwords.operator,
    },
    {
      email: "buyer@meridian.rix.local",
      name: "Industry Buyer",
      role: "INDUSTRY_BUYER",
      institutionId: null,
      orgName: "Meridian Demo",
      password: passwords.industryBuyer,
    },
  ] as const;
  const passwordHashes = await Promise.all(users.map(({ password }) => hash(password)));

  await transaction(async (tx) => {
    const institution = await tx.institution.upsert({
      where: { slug: demoInstitution.slug },
      update: {},
      create: {
        slug: demoInstitution.slug,
        name: demoInstitution.name,
        type: "PRIVATE_RND",
        country: "India",
        isPublished: false,
        onExchange: false,
      },
    });

    for (const [index, user] of users.entries()) {
      const data = {
        name: user.name,
        role: user.role,
        passwordHash: passwordHashes[index],
        institutionId: user.role === "INSTITUTION_ADMIN"
          || user.role === "LAB_MANAGER"
          || user.role === "OPERATOR"
          ? institution.id
          : user.institutionId,
        orgName: user.orgName,
        isActive: true,
      };

      await tx.user.upsert({
        where: { email: user.email },
        update: {
          ...data,
          authTokenVersion: { increment: 1 },
        },
        create: {
          ...data,
          email: user.email,
        },
      });
    }
  });
}
