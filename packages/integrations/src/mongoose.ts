import type { Context } from "@vibestart/core";
import {
  contribute,
  defineIntegration,
  file,
  gettingStarted,
  packageJson,
} from "@vibestart/core";

import { closeDatabase, migrationEntry } from "#/database.ts";
import { authVariant, todosExample } from "#/example.ts";
import { commentedShell } from "#/format.ts";
import { serverApp } from "#/server-environment.ts";
import { stackHeadline } from "#/stack-headline.ts";
import { templateFiles } from "#/templates.ts";
import { ultraciteOverrides } from "#/ultracite.ts";
import {
  agentsConventions,
  agentsMap,
  readmeSections,
  readmeTagline,
} from "#/vite-plus/slots.ts";

const renderIndex = (ctx: Context) => {
  const todos = todosExample(ctx.stack);

  return [
    'import mongoose from "mongoose";',
    "",
    ...(todos
      ? ['import { todoSchema } from "#src/schema/todos.ts";', ""]
      : []),
    ...(todos ? ['export { toTodo } from "#src/schema/todos.ts";', ""] : []),
    "// `migrateDatabase` builds the indexes once, at deploy, rather than every connection at startup.",
    "export const createDb = (url: string) => {",
    "  const connection = mongoose.createConnection(url, { autoIndex: false });",
    "",
    todos
      ? '  return { connection, todos: connection.model("Todo", todoSchema) };'
      : "  return { connection };",
    "};",
    "",
    "export type Database = ReturnType<typeof createDb>;",
    "",
  ].join("\n");
};

// Better Auth's MongoDB adapter creates its collections on first write but no indexes: these are the lookups it
// makes on every sign-in and session read, and the uniqueness it expects of an email and a session token.
const authIndexes = [
  '    native.collection("user").createIndexes([{ key: { email: 1 }, unique: true }]),',
  '    native.collection("session").createIndexes([',
  "      { key: { token: 1 }, unique: true },",
  "      { key: { userId: 1 } },",
  "    ]),",
  '    native.collection("account").createIndexes([{ key: { userId: 1 } }]),',
  '    native.collection("verification").createIndexes([{ key: { identifier: 1 } }]),',
];

const renderMigrate = (ctx: Context) => {
  const auth = ctx.has("better-auth");

  return [
    'import type { Database } from "#src/index.ts";',
    "",
    "/**",
    " * Builds the indexes declared by the models and preserves existing indexes.",
    ...(auth
      ? [" * Better Auth's collections get the indexes it queries by."]
      : []),
    " */",
    "export const migrateDatabase = async ({ connection }: Database) => {",
    "  await connection.createCollections();",
    "  await Promise.all(Object.values(connection.models).map(async (model) => {",
    "    await model.createIndexes();",
    "  }));",
    ...(auth
      ? [
          "  const native = connection.getClient().db();",
          "  await Promise.all([",
          ...authIndexes,
          "  ]);",
        ]
      : []),
    "};",
    "",
  ].join("\n");
};

const schemaConvention = (ctx: Context) =>
  [
    "Each collection is a Mongoose schema in `packages/db/src/schema/`, registered as a model in `createDb`. MongoDB has no migrations: a new field is optional, or has a default, so documents written before it still read. `vp run db:migrate` builds the indexes the schemas declare; run it after adding one. Remove obsolete indexes explicitly.",
    "Queries return plain objects (`.lean()`). The API exposes an `ObjectId` as a 24-character hex string `id`; validate one with Zod before a query uses it.",
    ...(ctx.has("better-auth")
      ? [
          "Better Auth's adapter owns the `user`, `session`, `account`, and `verification` collections; read its docs before adding a plugin.",
        ]
      : []),
  ].join(" ");

export const mongoose = defineIntegration({
  contribute: (ctx) => {
    const { dir } = serverApp(ctx);

    return [
      ...templateFiles(ctx, "mongoose/common"),
      file("packages/db/src/index.ts", renderIndex(ctx)),
      ...(todosExample(ctx.stack)
        ? templateFiles(ctx, `mongoose/${authVariant(ctx.stack)}`)
        : []),
      file("packages/db/src/migrate.ts", renderMigrate(ctx)),
      migrationEntry(ctx, [
        "await migrateDatabase(db);",
        closeDatabase(ctx.stack),
      ]),
      contribute(packageJson, {
        dependencies: ["mongoose"],
        devDependencies: [`${ctx.scope}/config`, "@types/node", "typescript"],
        exports: { ".": "./src/index.ts", "./migrate": "./src/migrate.ts" },
        imports: { "#src/*": "./src/*" },
        path: "packages/db",
      }),
      contribute(packageJson, { dependencies: [`${ctx.scope}/db`], path: dir }),
      contribute(packageJson, {
        path: ".",
        scripts: {
          "db:migrate": `vp run --filter ${ctx.scope}/${dir.slice("apps/".length)} db:migrate`,
        },
      }),
      contribute(agentsMap, {
        owns: "Mongoose schemas (`src/schema/`), index builds (`src/migrate.ts`), `createDb`",
        path: "packages/db",
      }),
      contribute(
        ultraciteOverrides,
        `{
  // Mongoose types SchemaTypeOptions as a class rather than an interface, so schema field definitions are object literals.
  files: ["packages/db/src/schema/**/*.ts"],
  rules: {
    "typescript/no-unsafe-class-instance-assignment": "off",
  },
}`
      ),
      contribute(agentsConventions, {
        text: schemaConvention(ctx),
        title: "Schema",
      }),
      contribute(readmeTagline, "Mongoose"),
      contribute(stackHeadline, { name: "Mongoose", role: "ORM" }),
      contribute(gettingStarted, { run: "vp run db:migrate" }),
      contribute(readmeSections, () =>
        [
          "## Database",
          "Edit a schema in `packages/db/src/schema/`. A new field is optional or has a default, so existing documents still read. Run the command below after adding indexes. Remove obsolete indexes explicitly.",
          [
            "```sh",
            commentedShell([
              ["vp run db:migrate", "builds the indexes the schemas declare"],
            ]),
            "```",
          ].join("\n"),
        ].join("\n\n")
      ),
    ];
  },
  id: "mongoose",
  kind: "orm",
  name: "Mongoose",
  description: "Mongoose 9 schemas and models for MongoDB",
  homepage: "https://mongoosejs.com",
  provides: ["document-orm"],
  requires: ["document-database"],
});
