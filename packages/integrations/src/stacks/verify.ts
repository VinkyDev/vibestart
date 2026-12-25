import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  appendFileSync,
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { arch, platform, release } from "node:os";
import path from "node:path";

import type { Stack } from "@vibestart/core";
import { fingerprint } from "@vibestart/core";

import { renderEnvFiles } from "#/env-files.ts";
import { e2e, playwright } from "#/testing/runners.ts";
import type { Platform, StackVerification } from "#/verification-projection.ts";
import type { Task } from "#/verification-store.ts";
import { writeRecords } from "#/verification-store.ts";
import { verification, verifiedGeneration } from "#/verification.ts";

import { print, projectEnv, writeEnvFiles, writeProject } from "./project.ts";

const logTail = (logFile: string, lines = 80) =>
  readFileSync(logFile, "utf-8").trimEnd().split("\n").slice(-lines).join("\n");

const environment = {
  arch: arch(),
  node: process.version,
  os: `${platform()} ${release()}`,
};

const hostPlatforms: Partial<Record<NodeJS.Platform, Platform>> = {
  linux: "linux",
  win32: "windows",
};

/** The platform whose records this machine's runs produce; elsewhere `verify` runs the Linux tasks and writes none. */
export const hostPlatform = hostPlatforms[platform()];

const firstTestPort = 20_000;

// Each worker needs two consecutive ports, below Linux's default ephemeral range.
export const maxVerificationWorkers = (32_768 - firstTestPort) / 2;

interface StackRun extends Task {
  force: boolean;
  out: string;
  worker: number;
}

const browserRunners = new Map([
  ["e2e", e2e],
  ["playwright", playwright],
]);

const browserInstaller = (stack: Stack) =>
  stack.framework === undefined || stack.testing === undefined
    ? undefined
    : browserRunners.get(stack.testing)?.installer;

const runCommand = async (
  command: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  log: number
) => {
  const child = spawn(command, {
    cwd,
    env,
    shell: true,
    stdio: ["ignore", log, log],
  });

  await once(child, "exit");

  return child.exitCode === 0;
};

// Serialize and deduplicate Chromium installs per runner within a verify shard so concurrent workers
// do not race writing the shared browser cache or re-spawn the installer for every stack.
const installedBrowsers = new Map<string, Promise<void>>();

const ensureBrowserInstalled = async (
  dir: string,
  installer: string,
  env: NodeJS.ProcessEnv,
  log: number
) => {
  let pending = installedBrowsers.get(installer);

  if (pending === undefined) {
    pending = (async () => {
      const ok = await runCommand(
        `vp exec ${installer} install chromium`,
        path.join(dir, "apps", "web"),
        env,
        log
      );

      if (!ok) {
        throw new Error(`Failed to install Chromium via ${installer}`);
      }
    })();
    installedBrowsers.set(installer, pending);
  }

  try {
    await pending;

    return true;
  } catch {
    if (installedBrowsers.get(installer) === pending) {
      installedBrowsers.delete(installer);
    }

    return false;
  }
};

export const verifyStack = async ({
  force,
  label,
  out,
  packageManager,
  platform: taskPlatform,
  stack,
  worker,
}: StackRun) => {
  // The output this run writes is the output its record vouches for, so it is generated once and compared here.
  const generation = await verifiedGeneration(stack, packageManager);

  const hash = await fingerprint({
    ...generation,
    envFiles: renderEnvFiles(generation.read),
  });

  if (!force && verification[taskPlatform][label]?.fingerprint === hash) {
    print(`${label} verified at this output`);

    return true;
  }

  const dir = path.join(out, label);
  writeProject(dir, generation);
  writeEnvFiles(dir, generation);
  const logFile = `${dir}.log`;
  const log = openSync(logFile, "w");
  const started = Date.now();

  const env = {
    ...projectEnv,
    E2E_TEST_PORT: String(firstTestPort + worker * 2),
  };

  const setupCommands = [
    "git init -q",
    ...generation.setup.map((command) => command.run),
  ];

  const installer = browserInstaller(stack);
  let passed = await runCommand(setupCommands.join(" && "), dir, env, log);

  if (passed && installer !== undefined) {
    passed = await ensureBrowserInstalled(dir, installer, env, log);
  }

  if (passed) {
    passed = await runCommand(`${packageManager} run ready`, dir, env, log);
  }

  closeSync(log);
  const seconds = Math.round((Date.now() - started) / 1000);

  if (!passed) {
    const serverLog = path.join(dir, "apps/web/.e2e/server.log");

    if (existsSync(serverLog)) {
      appendFileSync(
        logFile,
        `\nE2E server log:\n${readFileSync(serverLog, "utf-8")}`
      );
    }

    print(`${label} FAIL (${seconds}s), see ${logFile}`);
    // On CI the log file stays on the runner, so the reason has to reach the job output.
    print(logTail(logFile));

    return false;
  }

  print(`${label} PASS (${seconds}s)`);

  // After each stack, so an interrupted run keeps what it verified.
  if (hostPlatform !== undefined) {
    const record: StackVerification = {
      environment,
      fingerprint: hash,
      seconds,
      verifiedAt: new Date().toISOString(),
    };

    writeRecords(
      path.join(out, "results"),
      new Map([[`${hostPlatform}/${hash}`, record]])
    );
  }

  // CI needs the record and log; retaining every installed project exhausts the runner's disk.
  if (process.env.CI === "true") {
    rmSync(dir, { force: true, recursive: true });
  }

  return true;
};
