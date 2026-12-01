import { describe, expect, it } from "vite-plus/test";

import { fingerprint } from "#/verification.ts";

describe(fingerprint, () => {
  it("changes the fingerprint when only an environment default changes", async () => {
    const output = { files: [], setup: [] };

    const before = {
      ...output,
      envFiles: [{ content: "PORT=3000\n", path: "apps/server/.env" }],
    };

    const after = {
      ...output,
      envFiles: [{ content: "PORT=3001\n", path: "apps/server/.env" }],
    };

    await expect(fingerprint(after)).resolves.not.toBe(
      await fingerprint(before)
    );
  });
});
