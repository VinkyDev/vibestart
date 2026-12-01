import { createDb, createMigrationDb } from "#src/index.ts";
import { migrateDatabase } from "#src/migrate.ts";
import { testDatabaseName } from "#src/test-database-name.ts";

const runAsAdmin = async (adminUrl: URL, statement: string) => {
  const admin = createDb(adminUrl.href);

  try {
    await admin.$executeRawUnsafe(statement);
  } finally {
    await admin.$disconnect();
  }
};

/**
 * A migrated database of its own beside `DATABASE_URL`, dropped by `remove`. The random name lets
 * parallel test files, runners, and checkouts share one MySQL server.
 */
export const createTestDatabase = async () => {
  const { DATABASE_URL } = process.env;

  if (DATABASE_URL === undefined) {
    throw new Error("DATABASE_URL is not set");
  }

  const adminUrl = new URL(DATABASE_URL);
  const url = new URL(adminUrl);
  const name = testDatabaseName(adminUrl.pathname.slice(1));
  url.pathname = `/${name}`;

  await runAsAdmin(adminUrl, `create database \`${name}\``);
  const db = createDb(url.href);

  const remove = async () => {
    try {
      await db.$disconnect();
    } finally {
      await runAsAdmin(adminUrl, `drop database \`${name}\``);
    }
  };

  try {
    const migrationDb = createMigrationDb(url.href);

    try {
      await migrateDatabase(migrationDb);
    } finally {
      await migrationDb.$disconnect();
    }
  } catch (error) {
    await remove();
    throw error;
  }

  return { db, remove, url: url.href };
};
