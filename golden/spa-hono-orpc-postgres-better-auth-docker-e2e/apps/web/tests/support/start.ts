import { e2eBaseURL, startTestServer } from "./server.ts";

const { promise: stopped, resolve } = Promise.withResolvers<undefined>();

const onSignal = () => {
  resolve(undefined);
};

process.on("SIGINT", onSignal);

process.on("SIGTERM", onSignal);

const stop = await startTestServer(e2eBaseURL);

try {
  await stopped;
} finally {
  try {
    await stop();
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  }
}
