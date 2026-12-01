import { describe, expect, it, vi } from "vite-plus/test";

import { run } from "#/command-test-utils.ts";

describe("remote recipes", () => {
  const url = "http://127.0.0.1:1";

  it("reports a failed connection as an invalid recipe", async () => {
    const { exitCode, message, output } = await run(
      "api",
      "--dry-run",
      "--recipe",
      url
    );

    expect(exitCode).toBe(1);
    expect(output).toHaveProperty("error.code", "invalid-recipe");
    expect(message).toContain(url);
    expect(message).toContain("fetch failed");
  });

  it("reports an interrupted response body as an invalid recipe", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error("Connection lost during body read"));
          },
        })
      )
    );

    try {
      const { exitCode, message, output } = await run(
        "api",
        "--dry-run",
        "--recipe",
        url
      );

      expect(exitCode).toBe(1);
      expect(output).toHaveProperty("error.code", "invalid-recipe");
      expect(message).toContain(url);
      expect(message).toContain("Connection lost during body read");
    } finally {
      fetch.mockRestore();
    }
  });
});
