import { PrismaMariaDb } from "@prisma/adapter-mariadb";

import { PrismaClient } from "#src/generated/client.ts";

// MySQL 8.4 signs in with caching_sha2_password, which sends a password over a connection without TLS only
// once the driver fetches the server's public key.
const connectionUrl = (url: string, multipleStatements: boolean) => {
  const parsed = new URL(url);
  parsed.searchParams.set("allowPublicKeyRetrieval", "true");
  parsed.searchParams.set("multipleStatements", String(multipleStatements));

  return parsed.href;
};

export const createDb = (url: string) =>
  new PrismaClient({
    adapter: new PrismaMariaDb(connectionUrl(url, false)),
  });

// Only the migration client sends whole SQL scripts over the text protocol.
export const createMigrationDb = (url: string) =>
  new PrismaClient({
    adapter: new PrismaMariaDb(connectionUrl(url, true), { useTextProtocol: true }),
  });

export type Database = ReturnType<typeof createDb>;
