import { once } from "node:events";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";

import { app } from "#src/app.ts";
import { db } from "#src/context.ts";
import { env } from "#src/env.ts";

const publicDir = fileURLToPath(new URL("public", import.meta.url));

if (existsSync(publicDir)) {
  const index = serveStatic({ root: publicDir, path: "index.html" });
  app.use(serveStatic({ root: publicDir })).get("*", async (c, next) => {
    if (
      /^\/(?:api|rpc|assets)(?:\/|$)/u.test(c.req.path) ||
      !(c.req.header("Accept") ?? "").includes("text/html")
    ) {
      return await c.notFound();
    }

    return (await index(c, next)) ?? c.res;
  });
}

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`Server listening on http://localhost:${port}`);
});

const { promise: stopped, resolve } = Promise.withResolvers<undefined>();

const onSignal = () => {
  resolve(undefined);
};

process.on("SIGINT", onSignal);

process.on("SIGTERM", onSignal);

try {
  await stopped;

  server.close();

  await once(server, "close");

  await db.$client.end();
} finally {
  process.off("SIGINT", onSignal);
  process.off("SIGTERM", onSignal);
}
