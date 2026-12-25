import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { escapeRegExp } from "es-toolkit/string";

import type { PackageManager, Stack } from "@vibestart/core";
import { packageManagers, verificationSchema } from "@vibestart/core";

import type { Candidate } from "#/coverage.ts";
import { coverPlan, coveredBy } from "#/coverage.ts";
import { goldens } from "#/goldens.ts";
import { taskLabel } from "#/stack-label.ts";
import type {
  Platform,
  Projection,
  StackVerification,
} from "#/verification-projection.ts";
import { emptyProjection, platforms } from "#/verification-projection.ts";
import {
  verifiedFingerprint,
  verifiedOutput,
  verifiedStacks,
} from "#/verification.ts";

/** One stack to run `vp run ready` in, on one platform. */
export interface Task {
  readonly label: string;
  readonly packageManager: PackageManager;
  readonly platform: Platform;
  readonly stack: Stack;
}

const linuxTasks = (packageManager: PackageManager) =>
  verifiedStacks.map((stack): Task => ({
    label: taskLabel(stack, packageManager),
    packageManager,
    platform: "linux",
    stack,
  }));

/** Every task whose record counts: each verified stack on Linux under both package managers, each golden on Windows. */
export const tasks: readonly Task[] = [
  ...packageManagers.flatMap(linuxTasks),
  ...Object.values(goldens).map((stack): Task => ({
    label: taskLabel(stack),
    packageManager: "pnpm",
    platform: "windows",
    stack,
  })),
];

/** A lane is the Linux tasks of one package manager, whose passes cover one another's facets. */
const lane = async (packageManager: PackageManager): Promise<Candidate[]> =>
  await Promise.all(
    tasks
      .flatMap((task) =>
        task.platform === "linux" && task.packageManager === packageManager
          ? [task]
          : []
      )
      .map(async (task) => {
        const { facets } = await verifiedOutput(task.stack, packageManager);

        return { facets, label: task.label };
      })
  );

/** The goldens are the projects this repository shows, so each runs itself under pnpm wherever it is checked. */
const pinned = new Set(Object.values(goldens).map((stack) => taskLabel(stack)));

/** A record vouches for one output on one platform: `<platform>/<fingerprint>`. */
const keyOf = async (task: Task) =>
  `${task.platform}/${await verifiedFingerprint(task.stack, task.packageManager)}`;

/**
 * The branch CI on `main` writes, and nothing else does. Each record is a file `<platform>/<fingerprint>.json`, so
 * a record is never rewritten and concurrent writers never touch the same file.
 */
const store = {
  branch: "verification",
  repository: "https://github.com/VinkyDev/vibestart.git",
};

export const cloneStore = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "vibestart-verification-"));
  execFileSync(
    "git",
    [
      "clone",
      "--quiet",
      "--depth",
      "1",
      "--single-branch",
      "--branch",
      store.branch,
      store.repository,
      dir,
    ],
    { stdio: "inherit" }
  );

  return dir;
};

const recordPath = new RegExp(
  `(?:^|/)(?<key>(?:${platforms.join("|")})/[\\da-f]{64})\\.json$`,
  "u"
);

/** The records in the store layout under each directory, at any depth, by key. */
export const readRecords = (dirs: readonly string[]) => {
  const records = new Map<string, StackVerification>();

  for (const dir of dirs) {
    // download-artifact leaves the path uncreated when a run uploaded nothing.
    if (!existsSync(dir)) {
      continue;
    }

    for (const entry of readdirSync(dir, {
      encoding: "utf-8",
      recursive: true,
    })) {
      const key = recordPath.exec(entry.split(path.sep).join("/"))?.groups?.key;

      if (key === undefined) {
        continue;
      }

      const record = verificationSchema.valueType.parse(
        JSON.parse(readFileSync(path.join(dir, entry), "utf-8"))
      );

      if (!key.endsWith(`/${record.fingerprint}`)) {
        throw new Error(
          `${path.join(dir, entry)} records fingerprint ${record.fingerprint}`
        );
      }

      records.set(key, record);
    }
  }

  return records;
};

/** Writes each record into `dir` in the store layout; a record already there stays as it was. */
export const writeRecords = (
  dir: string,
  records: ReadonlyMap<string, StackVerification>
) => {
  let written = 0;

  for (const [key, record] of records) {
    const file = path.join(dir, `${key}.json`);

    if (!existsSync(file)) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
      written += 1;
    }
  }

  return written;
};

/** The records that vouch for a task at the current output. */
export const currentRecords = async (
  records: ReadonlyMap<string, StackVerification>
) => {
  const keys = await Promise.all(tasks.map(keyOf));

  return new Map(
    keys.flatMap((key) => {
      const record = records.get(key);

      return record === undefined ? [] : [[key, record] as const];
    })
  );
};

/** Each platform's records for the current output by label, and the Linux tasks those records cover. */
export const projectionOf = async (
  records: ReadonlyMap<string, StackVerification>
): Promise<Projection> => {
  const entries = await Promise.all(
    tasks.map(async (task) => ({
      record: records.get(await keyOf(task)),
      task,
    }))
  );

  const projection = emptyProjection();

  for (const { record, task } of entries.toSorted((a, b) =>
    a.task.label.localeCompare(b.task.label)
  )) {
    if (record !== undefined) {
      projection[task.platform][task.label] = record;
    }
  }

  const passed = new Set(Object.keys(projection.linux));

  const lanes = await Promise.all(
    packageManagers.map(async (packageManager) => {
      const witnesses = coveredBy(await lane(packageManager), passed);

      const covered = await Promise.all(
        tasks
          .flatMap((task) => {
            const by = witnesses.get(task.label);

            return task.platform === "linux" &&
              task.packageManager === packageManager &&
              by !== undefined
              ? [{ by, task }]
              : [];
          })
          .map(async ({ by, task }) => ({
            by,
            fingerprint: await verifiedFingerprint(task.stack, packageManager),
            label: task.label,
          }))
      );

      return { covered, packageManager };
    })
  );

  for (const { covered, packageManager } of lanes) {
    for (const { by, fingerprint, label } of covered) {
      projection.coverage[packageManager][label] = { by, fingerprint };
    }
  }

  return projection;
};

/** The tasks to run so that the projection covers every Linux task and has every golden's Windows record. */
export const pendingTasks = async (projection: Projection) => {
  const passed = new Set(Object.keys(projection.linux));

  const lanes = await Promise.all(
    packageManagers.map(async (packageManager) =>
      coverPlan(
        await lane(packageManager),
        passed,
        packageManager === "pnpm" ? pinned : new Set()
      )
    )
  );

  const planned = new Set(lanes.flat().map((label) => `linux ${label}`));

  return tasks.filter((task) =>
    task.platform === "windows"
      ? projection.windows[task.label] === undefined
      : planned.has(`linux ${task.label}`)
  );
};

const exactly = (labels: readonly string[]) =>
  `^(?:${labels.map(escapeRegExp).join("|")})$`;

/**
 * Calibrated from CI verification logs so shards balance by work instead of stack count
 * and workers run the heaviest stacks first.
 */
export const estimatedSeconds = ({ packageManager, stack }: Task) => {
  let seconds = 25;

  if (stack.mobile === "expo") {
    seconds += 65;
  }

  if (stack.auth === "better-auth") {
    seconds += 30;
  }

  if (stack.orm === "prisma") {
    seconds += 25;
  }

  if (stack.framework === "next") {
    seconds += 20;
  } else if (stack.framework === "tanstack-start") {
    seconds += 12;
  }

  if (stack.database === "mysql") {
    seconds += 15;
  } else if (stack.database === "postgres" || stack.database === "sqlite") {
    seconds += 10;
  }

  if (stack.runtime === "workers") {
    seconds += 12;
  }

  if (stack.framework !== undefined && stack.testing !== undefined) {
    seconds += 12;
  }

  if (packageManager === "bun") {
    seconds -= 25;
  }

  return Math.max(10, seconds);
};

/**
 * Linux runs two stacks at a time across up to seventeen shards; Windows splits its goldens
 * across up to three runners (17 + 3 = 20, matching GitHub's public-repo concurrency cap).
 */
const capacity = {
  linux: { jobs: 2, runner: "ubuntu-24.04", shards: 17, stacksPerShard: 6 },
  windows: { jobs: 1, runner: "windows-2025", shards: 3, stacksPerShard: 4 },
} satisfies Record<
  Platform,
  { jobs: number; runner: string; shards: number; stacksPerShard: number }
>;

/** CI jobs for the tasks no record vouches for, `<platform>-<shard>`, balanced by estimated duration (LPT). */
export const batchesOf = (pending: readonly Task[]) =>
  platforms.flatMap((platform) => {
    const platformTasks = pending
      .filter((task) => task.platform === platform)
      .toSorted(
        (a, b) =>
          estimatedSeconds(b) - estimatedSeconds(a) ||
          a.label.localeCompare(b.label)
      );

    if (platformTasks.length === 0) {
      return [];
    }

    const {
      jobs,
      runner,
      shards: maxShards,
      stacksPerShard,
    } = capacity[platform];

    const shards = Math.min(
      maxShards,
      Math.ceil(platformTasks.length / stacksPerShard)
    );

    const buckets: { load: number; tasks: Task[] }[] = Array.from(
      { length: shards },
      () => ({ load: 0, tasks: [] })
    );

    for (const task of platformTasks) {
      let [lightest] = buckets;

      for (const bucket of buckets) {
        if (lightest === undefined || bucket.load < lightest.load) {
          lightest = bucket;
        }
      }

      if (lightest !== undefined) {
        lightest.tasks.push(task);
        lightest.load += estimatedSeconds(task);
      }
    }

    return buckets.flatMap((bucket, shard) =>
      bucket.tasks.length === 0
        ? []
        : [
            {
              browser: bucket.tasks.some(
                ({ stack }) =>
                  stack.framework !== undefined && stack.testing !== undefined
              ),
              jobs,
              mongodb: bucket.tasks.some(
                ({ stack }) => stack.database === "mongodb"
              ),
              mysql: bucket.tasks.some(
                ({ stack }) => stack.database === "mysql"
              ),
              name: `${platform}-${shard}`,
              pattern: exactly(
                bucket.tasks.map((task) => task.label).toSorted()
              ),
              platform,
              postgres: bucket.tasks.some(
                ({ stack }) => stack.database === "postgres"
              ),
              runner,
            },
          ]
    );
  });
