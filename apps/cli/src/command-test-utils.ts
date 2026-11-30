import { runCommand } from "citty";
import { vi } from "vite-plus/test";
import { z } from "zod";

import { command } from "#/command.ts";

const failureSchema = z.object({ error: z.object({ message: z.string() }) });

export const run = async (...rawArgs: string[]) => {
  const writes: string[] = [];

  const write = vi
    .spyOn(process.stdout, "write")
    .mockImplementation((chunk: string | Uint8Array) => {
      writes.push(String(chunk));

      return true;
    });

  try {
    await runCommand(command, { rawArgs: [...rawArgs, "--json"] });
  } finally {
    write.mockRestore();
  }

  const { exitCode } = process;
  process.exitCode = undefined;
  const output: unknown = JSON.parse(writes.join(""));
  const failure = failureSchema.safeParse(output);

  return {
    exitCode,
    message: failure.success ? failure.data.error.message : undefined,
    output,
  };
};
