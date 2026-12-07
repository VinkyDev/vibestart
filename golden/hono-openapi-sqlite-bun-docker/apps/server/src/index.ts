import { serve } from "bun";

import { app } from "#src/app.ts";
import { db } from "#src/context.ts";
import { env } from "#src/env.ts";

const server = serve({ fetch: app.fetch, port: env.PORT });
const { port } = server;

console.log(`Server listening on http://localhost:${port}`);

const { promise: stopped, resolve } = Promise.withResolvers<undefined>();

const onSignal = () => {
  resolve(undefined);
};

process.on("SIGINT", onSignal);

process.on("SIGTERM", onSignal);

try {
  await stopped;

  await server.stop();

  db.$client.close();
} finally {
  process.off("SIGINT", onSignal);
  process.off("SIGTERM", onSignal);
}
