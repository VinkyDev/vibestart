import { queryOptions } from "@tanstack/react-query";

import { getSession } from "#src/lib/auth.ts";

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: getSession,
  staleTime: 30_000,
});
