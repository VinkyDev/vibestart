import { describe, expect, it } from "vite-plus/test";

import {
  check,
  compose,
  generate,
  createBlueprintSchema,
  legalStacks,
  resolve,
} from "@vibestart/core";

import agentsEffect from "#/effect/agents-effect.md?raw";
import { registry } from "#/registry.ts";

describe("stack modes", () => {
  it("generates the Effect design without a second transport or state stack", async () => {
    const output = await generate(
      registry,
      {
        stack: compose(registry, {
          mode: "effect",
          database: "postgres",
          desktop: "electron",
          mobile: "expo",
        }),
        addons: [],
        channel: "recommended",
      },
      { name: "effect-app" }
    );

    const manifests = output.files
      .filter(
        ({ path }) =>
          path.endsWith("package.json") || path === "pnpm-workspace.yaml"
      )
      .map(({ content }) => content)
      .join("\n");

    for (const dependency of [
      "@tanstack/react-query",
      "@orpc/",
      '"hono"',
      '"zod"',
      '"undici"',
      '"es-toolkit"',
    ]) {
      expect(manifests).not.toContain(dependency);
    }

    const sources = output.files
      .filter(({ path }) => !path.endsWith(".md"))
      .map(({ content }) => content)
      .join("\n");

    for (const forbidden of [
      'from "zod"',
      'from "es-toolkit',
      "query-client.ts",
    ]) {
      expect(sources).not.toContain(forbidden);
    }

    for (const expected of [
      '"@effect/atom-react"',
      "drizzle-orm/effect-postgres",
      'export const apiPaths: readonly string[] = ["/rpc", "/api"];',
      '"mode": "effect"',
    ]) {
      expect(sources).toContain(expected);
    }
  });

  it("equips Effect projects with the root Effect package and agent guide", async () => {
    const { files } = await generate(
      registry,
      {
        stack: compose(registry, { mode: "effect", database: null }),
        addons: ["knip"],
        channel: "recommended",
      },
      { name: "effect-app" }
    );

    expect(
      files.find(({ path }) => path === "package.json")?.content
    ).toContain('"effect": "catalog:"');
    expect(files.find(({ path }) => path === "knip.json")?.content).toContain(
      '"ignoreDependencies": ["effect"]'
    );
    expect(files.find(({ path }) => path === "AGENTS.md")?.content).toContain(
      agentsEffect.trimEnd()
    );
  });

  it("keeps existing recipes in standard mode", () => {
    const stack = { ...compose(registry, {}) };
    delete stack.mode;

    expect(
      createBlueprintSchema(registry).parse({ channel: "recommended", stack })
        .stack.mode
    ).toBe("standard");
  });

  it("offers both test runners with optional persistence, authentication, desktop, and mobile", () => {
    const { stacks } = resolve(registry, { mode: "effect" });

    expect(stacks).toHaveLength(240);

    for (const database of [undefined, "postgres", "sqlite"]) {
      for (const auth of database === undefined
        ? [undefined]
        : [undefined, "better-auth"]) {
        for (const desktop of [undefined, "electron"]) {
          for (const mobile of [undefined, "expo"]) {
            for (const testing of ["playwright", "e2e"]) {
              for (const deployment of [undefined, "docker"]) {
                expect(
                  stacks.map((stack) => ({
                    mode: stack.mode,
                    database: stack.database,
                    auth: stack.auth,
                    desktop: stack.desktop,
                    mobile: stack.mobile,
                    testing: stack.testing,
                    deployment: stack.deployment,
                    orm: database === undefined ? undefined : "drizzle",
                  }))
                ).toContainEqual(
                  expect.objectContaining({
                    mode: "effect",
                    database,
                    auth,
                    desktop,
                    mobile,
                    testing,
                    deployment,
                    orm: database === undefined ? undefined : "drizzle",
                  })
                );
              }
            }
          }
        }
      }
    }
  });

  it.each(["playwright", "e2e"])(
    "omits unused database and auth code with %s",
    async (testing) => {
      const output = await generate(
        registry,
        {
          stack: compose(registry, {
            mode: "effect",
            database: null,
            auth: null,
            orm: null,
            testing,
          }),
          addons: [],
          channel: "recommended",
        },
        { name: "effect-app" }
      );

      const files = output.files.map(({ path }) => path);

      expect(files).not.toContain("packages/db/src/index.ts");
      expect(files).not.toContain("packages/auth/src/index.ts");
      expect(files).not.toContain("apps/server/src/migrate.ts");

      const source = output.files
        .filter(({ path }) => !path.endsWith(".md"))
        .map(({ content }) => content)
        .join("\n");

      for (const unused of [
        "DATABASE_URL",
        "BETTER_AUTH",
        "drizzle-orm",
        "@effect/sql-pg",
        "@effect/sql-sqlite-node",
        "@effect-app/db",
        "@effect-app/auth",
      ]) {
        expect(source).not.toContain(unused);
      }
    }
  );

  it.each([
    { mode: "effect", frontend: "react", database: "postgres" },
    { mode: "effect", frontend: "react", database: "sqlite" },
    { mode: "effect", frontend: "solid", database: "postgres" },
    { mode: "effect", frontend: "solid", database: "sqlite" },
    { mode: "standard", frontend: "solid", database: "postgres" },
  ])(
    "describes unauthenticated $database todos as shared data on $frontend in $mode mode",
    async ({ database, frontend, mode }) => {
      const { files } = await generate(
        registry,
        {
          stack: compose(registry, {
            mode,
            frontend,
            framework: "spa",
            api: mode === "effect" ? "effect-rpc" : "orpc",
            database,
            auth: null,
          }),
          addons: [],
          channel: "recommended",
        },
        { name: "example-app" }
      );

      const pagePath =
        frontend === "solid"
          ? "apps/web/src/todos.tsx"
          : "apps/web/src/routes/todos.tsx";

      const page = files.find(({ path }) => path === pagePath)?.content;

      expect(page).toContain("Shared by everyone who opens the app.");
      expect(page).not.toContain("Private to your account.");
    }
  );

  it.each([null, "postgres", "sqlite"])(
    "documents the required public origin for %s Effect containers without auth",
    async (database) => {
      const { files } = await generate(
        registry,
        {
          stack: compose(registry, {
            mode: "effect",
            database,
            auth: null,
            deployment: "docker",
          }),
          addons: [],
          channel: "recommended",
        },
        { name: "effect-app" }
      );

      const production = files
        .find(({ path }) => path === "README.md")
        ?.content.split("## Production")[1];

      expect(production).toContain("`APP_URL` (the public origin)");
      expect(production).not.toContain("BETTER_AUTH");

      expect(production?.includes("The migration reads `DATABASE_URL`;")).toBe(
        database !== null
      );
    }
  );

  it.each(["postgres", "sqlite"] as const)(
    "trusts the packaged Electron renderer origin in %s Effect auth and stateless RPC",
    async (database) => {
      const [withAuth, stateless] = await Promise.all([
        generate(
          registry,
          {
            stack: compose(registry, {
              mode: "effect",
              database,
              auth: "better-auth",
              desktop: "electron",
            }),
            addons: [],
            channel: "recommended",
          },
          { name: "effect-app" }
        ),
        generate(
          registry,
          {
            stack: compose(registry, {
              mode: "effect",
              database: null,
              auth: null,
              orm: null,
              desktop: "electron",
            }),
            addons: [],
            channel: "recommended",
          },
          { name: "effect-app" }
        ),
      ]);

      expect(
        withAuth.files.find(
          ({ path }) => path === "apps/desktop/vite.main.config.ts"
        )?.content
      ).toContain("ssr: { noExternal: true },");
      expect(
        withAuth.files.find(
          ({ path }) => path === "packages/electron/src/index.ts"
        )?.content
      ).toContain("export const DesktopVersions = Schema.Struct({");
      expect(
        withAuth.files.find(({ path }) => path === "packages/auth/src/index.ts")
          ?.content
      ).toContain("trustedOrigins: [rendererOrigin],");
      expect(
        stateless.files.find(({ path }) => path === "packages/api/package.json")
          ?.content
      ).toContain('"@effect-app/electron": "workspace:*"');
      expect(
        stateless.files.find(({ path }) => path === "packages/api/src/index.ts")
          ?.content
      ).toContain("origin !== rendererOrigin");
    }
  );

  it.each(["postgres", "sqlite"] as const)(
    "configures Expo and Electron origins, mobile Effect atoms, and development NODE_ENV on %s",
    async (database) => {
      const [withAuth, publicTodos] = await Promise.all([
        generate(
          registry,
          {
            stack: compose(registry, {
              mode: "effect",
              database,
              auth: "better-auth",
              desktop: "electron",
              mobile: "expo",
            }),
            addons: [],
            channel: "recommended",
          },
          { name: "effect-app" }
        ),
        generate(
          registry,
          {
            stack: compose(registry, {
              mode: "effect",
              database,
              auth: null,
              mobile: "expo",
            }),
            addons: [],
            channel: "recommended",
          },
          { name: "effect-app" }
        ),
      ]);

      const authIndex = withAuth.files.find(
        ({ path }) => path === "packages/auth/src/index.ts"
      )?.content;

      expect(authIndex).toContain("plugins: [expo()],");
      expect(authIndex).toContain(
        'trustedOrigins: [rendererOrigin, "effect-app://"],'
      );
      expect(
        withAuth.files.find(({ path }) => path === "README.md")?.content
      ).toContain("NODE_ENV=development");
      expect(
        withAuth.files.find(({ path }) => path === "apps/mobile/src/lib/api.ts")
          ?.content
      ).toContain("await authClient.getCookie()");
      expect(
        publicTodos.files.find(
          ({ path }) => path === "apps/mobile/src/lib/api.ts"
        )?.content
      ).toContain(
        'Layer.succeed(FetchHttpClient.RequestInit, { credentials: "omit" })'
      );
    }
  );

  it.each([
    { backend: "hono" },
    { api: "orpc" },
    { orm: "prisma" },
    { database: "mysql" },
    { framework: "next" },
    { runtime: "bun" },
    { runtime: "workers" },
  ])("rejects unadapted choices in Effect mode: %j", (choice) => {
    const stack = { ...compose(registry, { mode: "effect" }), ...choice };

    expect(check(registry, stack).length).toBeGreaterThan(0);
  });

  it("never changes modes while repairing a choice within a mode", () => {
    const result = resolve(
      registry,
      { mode: "effect", database: "mysql" },
      { keep: ["mode"] }
    );

    expect(result.fixes.length).toBeGreaterThan(0);
    expect(
      result.fixes
        .flatMap(({ changes }) => changes)
        .every(({ kind }) => kind !== "mode")
    ).toBeTruthy();
  });

  it("keeps Effect transports out of every standard stack", () => {
    for (const stack of legalStacks(registry).filter(
      ({ mode }) => mode === "standard"
    )) {
      expect(stack.backend).not.toBe("effect-http");
      expect(stack.api).not.toBe("effect-rpc");
    }
  });
});
