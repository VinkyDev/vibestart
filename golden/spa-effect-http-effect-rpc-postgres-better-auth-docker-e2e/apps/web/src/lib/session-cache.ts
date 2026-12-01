import { Effect, Exit } from "effect";

import { getSession } from "#src/lib/auth.ts";

export const createSessionCache = () => {
  const [session, invalidate] = Effect.runSync(
    Effect.cachedInvalidateWithTTL(
      Effect.tryPromise({ try: getSession, catch: (error) => error }),
      (exit) => (Exit.isSuccess(exit) ? "30 seconds" : 0)
    )
  );

  return {
    get: async () => await Effect.runPromise(session),
    invalidate: () => {
      Effect.runSync(invalidate);
    },
  };
};
