import "dotenv/config";
import { prisma } from "./db";
import { seedDemoUsers } from "./seedDemoUsers";

async function main() {
  try {
    await seedDemoUsers();
    console.log("Demo accounts seeded.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(
      "Demo-account seed failed:",
      message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted database URL]"),
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
