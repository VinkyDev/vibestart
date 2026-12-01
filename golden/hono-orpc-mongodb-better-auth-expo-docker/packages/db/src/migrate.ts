import type { Database } from "#src/index.ts";

/**
 * Builds the indexes declared by the models and preserves existing indexes.
 * Better Auth's collections get the indexes it queries by.
 */
export const migrateDatabase = async ({ connection }: Database) => {
  await connection.createCollections();
  await Promise.all(
    Object.values(connection.models).map(async (model) => {
      await model.createIndexes();
    })
  );
  const native = connection.getClient().db();
  await Promise.all([
    native
      .collection("user")
      .createIndexes([{ key: { email: 1 }, unique: true }]),
    native
      .collection("session")
      .createIndexes([
        { key: { token: 1 }, unique: true },
        { key: { userId: 1 } },
      ]),
    native.collection("account").createIndexes([{ key: { userId: 1 } }]),
    native
      .collection("verification")
      .createIndexes([{ key: { identifier: 1 } }]),
  ]);
};
