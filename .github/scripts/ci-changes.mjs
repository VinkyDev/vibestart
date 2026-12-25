// Classifies changed paths for CI job gating. Unknown paths or diff errors fail open (every gate runs).
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const effectGoldenPrefix =
  "golden/spa-effect-http-effect-rpc-postgres-better-auth-docker-e2e/";

const inertEverywhere = [
  /^docs\//u,
  /^skills\//u,
  /^prototypes\//u,
  /^\.(?:agents|claude|vscode|vite-hooks)\//u,
  /^(?:AGENTS|CONTRIBUTING|GLOSSARY|README(?:\.zh)?|REVIEW)\.md$/u,
  /^(?:LICENSE|\.coderabbit\.yaml|\.gitattributes|\.gitignore)$/u,
  /^\.github\/(?:pull_request_template\.md|workflows\/release\.yml)$/u,
];

const skipsPlan = [
  ...inertEverywhere,
  /^apps\/cli\//u,
  /^apps\/web\//u,
  /^packages\/ui\//u,
];

const skipsStudio = [...inertEverywhere, /^apps\/cli\//u, /^golden\//u];

const skipsEffect = [
  ...inertEverywhere,
  /^apps\/cli\//u,
  /^apps\/web\//u,
  /^packages\/ui\//u,
];

const matchesAny = (file, patterns) =>
  patterns.some((pattern) => pattern.test(file));

export const classifyChangedFiles = (files) => {
  if (files === null) {
    return { effect: true, plan: true, studio: true };
  }

  let effect = false;
  let plan = false;
  let studio = false;

  for (const file of files) {
    if (!matchesAny(file, skipsPlan)) {
      plan = true;
    }

    if (!matchesAny(file, skipsStudio)) {
      studio = true;
    }

    if (
      !matchesAny(file, skipsEffect) &&
      (!file.startsWith("golden/") || file.startsWith(effectGoldenPrefix))
    ) {
      effect = true;
    }
  }

  return { effect, plan, studio };
};

const zeroSha = /^0+$/u;

const gitDiffFiles = (base, head) => {
  const output = execFileSync("git", ["diff", "--name-only", base, head], {
    encoding: "utf-8",
  });

  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
};

const resolveChangedFiles = () => {
  const event = process.env.GITHUB_EVENT_NAME ?? "";

  if (event === "workflow_dispatch") {
    return null;
  }

  try {
    if (event === "pull_request") {
      return gitDiffFiles("HEAD^1", "HEAD");
    }

    const before = process.env.BEFORE_SHA ?? "";
    const head = process.env.HEAD_SHA ?? "HEAD";

    if (before === "" || zeroSha.test(before)) {
      return null;
    }

    try {
      execFileSync("git", ["cat-file", "-e", `${before}^{commit}`], {
        stdio: "ignore",
      });
    } catch {
      execFileSync(
        "git",
        ["fetch", "--no-tags", "--depth=1", "origin", before],
        {
          stdio: "ignore",
        }
      );
    }

    return gitDiffFiles(before, head);
  } catch {
    return null;
  }
};

if (process.argv[1] === import.meta.filename) {
  const files = resolveChangedFiles();
  const gates = classifyChangedFiles(files);
  const outputPath = process.env.GITHUB_OUTPUT;

  const lines = Object.entries(gates).map(
    ([key, value]) => `${key}=${String(value)}`
  );

  if (outputPath !== undefined && outputPath !== "") {
    appendFileSync(outputPath, `${lines.join("\n")}\n`);
  }

  process.stdout.write(
    `${JSON.stringify({ files: files?.length ?? "fail-open", gates })}\n`
  );
}
