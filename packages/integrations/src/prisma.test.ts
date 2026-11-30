import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { goldens } from "#/goldens.ts";
import { verifiedGeneration } from "#/verification.ts";

const script = `CREATE FUNCTION notify_on_insert() RETURNS trigger AS $body$
BEGIN
  PERFORM pg_notify('new_record', NEW.id::text);
  RETURN NEW;
END;
$body$ LANGUAGE plpgsql;

CREATE TRIGGER notify_on_insert AFTER INSERT ON todos
FOR EACH ROW EXECUTE FUNCTION notify_on_insert();
`;

const probe = `
import { migrateDatabase } from "./migrate.ts";

const statements = [];
const session = {
  $executeRaw: async () => 1,
  $executeRawUnsafe: async (sql) => statements.push(sql),
  $queryRaw: async () => [],
};

await migrateDatabase({ $transaction: (run) => run(session) });
console.log(JSON.stringify(statements.slice(2)));
`;

describe("the generated Prisma migrator", () => {
  it("passes a PostgreSQL trigger migration to the driver as one script", async () => {
    const stack =
      goldens["tanstack-start-self-orpc-postgres-prisma-better-auth-docker"];

    if (stack === undefined) {
      throw new Error("The Prisma PostgreSQL golden is missing");
    }

    const { files } = await verifiedGeneration(stack);

    const source = files.find(
      (file) => file.path === "packages/db/src/migrate.ts"
    );

    if (source === undefined) {
      throw new Error("The generated Prisma migrator is missing");
    }

    const dir = await mkdtemp(path.join(tmpdir(), "vibestart-prisma-"));

    try {
      const migration = path.join(dir, "migrations", "1_trigger");
      await mkdir(migration, { recursive: true });
      await Promise.all([
        writeFile(path.join(dir, "migrate.ts"), source.content),
        writeFile(path.join(dir, "probe.mjs"), probe),
        writeFile(path.join(migration, "migration.sql"), script),
      ]);

      const output = execFileSync(process.execPath, ["probe.mjs"], {
        cwd: dir,
        encoding: "utf-8",
      });

      expect(output.trim()).toBe(JSON.stringify([script]));
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});
