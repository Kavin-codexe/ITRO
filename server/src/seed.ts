import "dotenv/config";
import { prisma } from "./db";
import { hashPassword } from "./lib/tokens";
import { seedCatalog } from "./seedCatalog";
import { getDemoUsersPassword, seedDemoUsers } from "./seedDemoUsers";

/**
 * The default seed creates no demo tenants or accounts beyond the platform admin.
 * Demo users are created only with SEED_DEMO_USERS=true in development.
 *
 * By default this seed creates no demo institutions, labs, services, experts,
 * buyers or orders. With the development-only opt-in, it creates one unpublished
 * demo institution and role accounts. It only bootstraps:
 *   1. the platform-fee singleton,
 *   2. one platform SUPER_ADMIN so you can sign in and configure the platform,
 *   3. the platform-owned industry / test / package catalog (provider links are
 *      created for whatever real Services exist at seed time).
 *
 * The bootstrap admin password must be provided through the environment.
 */

const SUPER_ADMIN_EMAIL = process.env.SEED_SUPERADMIN_EMAIL ?? "super@rix.local";

function getInitialSuperAdminPassword(demoUsersPassword?: string): string {
  const password = process.env.SUPERADMIN_INITIAL_PASSWORD || demoUsersPassword;
  if (!password) throw new Error("[seed] SUPERADMIN_INITIAL_PASSWORD is required.");
  return password;
}

async function main() {
  const demoUsersPassword = getDemoUsersPassword(process.env);
  const superAdminPassword = getInitialSuperAdminPassword(demoUsersPassword);

  // 1. Platform fee singleton — global MARKUP_PERCENT 12% (create-only; never clobbers admin config).
  await prisma.platformSetting.upsert({
    where: { id: "global" },
    update: {},
    create: { id: "global", feeMode: "MARKUP_PERCENT", feeValue: 12 },
  });

  // 2. Platform SUPER_ADMIN bootstrap (not a tenant). Idempotent; never overwrites an edited account.
  const passwordHash = await hashPassword(superAdminPassword);
  await prisma.user.upsert({
    where: { email: SUPER_ADMIN_EMAIL },
    update: {},
    create: {
      email: SUPER_ADMIN_EMAIL,
      name: "Platform Super Admin",
      role: "SUPER_ADMIN",
      passwordHash,
      institutionId: null,
    },
  });

  if (demoUsersPassword) {
    await seedDemoUsers(process.env);
  }

  // 3. Industry / test / package catalog (platform-owned content).
  await seedCatalog();

  // eslint-disable-next-line no-console
  console.log(`\n=== ITRO seed complete${demoUsersPassword ? " (development demo users enabled)" : ""} ===`);
  // eslint-disable-next-line no-console
  console.log(`Platform super admin: ${SUPER_ADMIN_EMAIL}\n`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error("Seed failed:", err);
    await prisma.$disconnect();
    process.exit(1);
  });
