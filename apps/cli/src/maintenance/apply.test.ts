import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { execa } from "execa";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { writePlan } from "#/maintenance/apply.ts";
import { readText, writeText } from "#/maintenance/files.ts";
import { snapshotOf } from "#/maintenance/model.ts";

const roots: string[] = [];

const change = (file: string, before: string, after: string) => ({
  after,
  before,
  conflict: false,
  path: file,
});

describe("writing a plan", () => {
  afterAll(() => {
    for (const cwd of roots) {
      rmSync(cwd, { force: true, recursive: true });
    }
  });

  it("writes nothing when any planned file changed after planning", async () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "vibestart-apply-"));
    roots.push(cwd);
    writeText(cwd, "package.json", "{}\n");
    writeText(cwd, "Dockerfile", "FROM planned\n");
    await execa("git", ["init", "--quiet"], { cwd });
    await execa("git", ["add", "package.json", "Dockerfile"], { cwd });
    writeText(cwd, "Dockerfile", "FROM edited-after-planning\n");

    const plan = {
      changes: [
        change("package.json", "{}\n", '{"private":true}\n'),
        change("Dockerfile", "FROM planned\n", "FROM target\n"),
      ],
      conflicts: [],
      manual: [],
      target: snapshotOf(
        "1.0.0",
        "example",
        { addons: [], channel: "recommended", stack: {} },
        []
      ),
    };

    await expect(writePlan(cwd, plan)).rejects.toThrow(
      "Changed since planning: Dockerfile"
    );
    expect(readText(cwd, "package.json")).toBe("{}\n");
  });

  it("cleans up the temporary file when replacement fails", () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "vibestart-apply-"));
    roots.push(cwd);
    mkdirSync(path.join(cwd, "Dockerfile"));

    expect(() => {
      writeText(cwd, "Dockerfile", "FROM target\n");
    }).toThrow(/rename/u);
    expect(readdirSync(cwd)).toStrictEqual(["Dockerfile"]);
  });
});
