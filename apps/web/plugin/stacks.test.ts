import { describe, expect, it } from "vite-plus/test";

import { fingerprint } from "@vibestart/core";

import { noteText } from "../src/lib/i18n.ts";
import { projectKey } from "../src/lib/project.ts";
import { verifiedAddons } from "../src/lib/stack.ts";
import { stacks } from "../src/lib/stacks.ts";
import { overwriteGetLocale } from "../src/paraglide/runtime.js";
import { importStacks } from "./index.ts";

const { project, stackLabels, stackPreview } = await importStacks();
const defaultKey = projectKey(verifiedAddons);

describe(stackPreview, () => {
  it("resolves preview labels in the same order in the browser and at build time", () => {
    expect(stacks.map(({ label }) => label)).toStrictEqual(stackLabels);
  });

  it("holds every project of the stack, each content once", async () => {
    const label = "spa-hono-orpc-postgres-better-auth-docker-e2e";
    const { contents, projects } = await stackPreview(label);

    expect(new Set(contents).size).toBe(contents.length);

    const expanded = Object.entries(projects).map(([key, preview]) => [
      key,
      {
        ...preview,
        files: preview.files.map((file) => ({
          ...file,
          content: contents[file.content],
        })),
      },
    ]);

    const generated = await Promise.all(
      Object.keys(projects).map(
        async (key) => [key, await project(label, key)] as const
      )
    );

    expect(expanded).toStrictEqual(generated);
    expect(Object.keys(projects)).toHaveLength(16);
  });

  it("carries the record the fingerprint check compares its default project to", async () => {
    const label = "spa-hono-orpc-postgres-better-auth-docker-e2e";
    const { verification } = await stackPreview(label);

    // A checkout without `stacks pull` records nothing, and the preview carries no record.
    const expected =
      verification === null
        ? null
        : await fingerprint(await project(label, defaultKey));

    expect(verification?.fingerprint ?? null).toBe(expected);
  });
});

describe("getting-started notes", () => {
  it("word every note as the messages do", { timeout: 120_000 }, async () => {
    overwriteGetLocale(() => "en");

    const projects = await Promise.all(
      stackLabels.map(async (label) => await project(label, defaultKey))
    );

    const notes = projects.flatMap(({ gettingStarted }) =>
      gettingStarted.flatMap(({ note }) => note ?? [])
    );

    expect(notes).not.toHaveLength(0);

    for (const note of notes) {
      expect(noteText(note)).toBe(note.text);
    }
  });
});
