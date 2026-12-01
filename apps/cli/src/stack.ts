import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import type { ParseError } from "jsonc-parser";
import { parse, printParseErrorCode } from "jsonc-parser";
import { z } from "zod";

import type { Choices, Resolution, Stack } from "@vibestart/core";
import { createBlueprintSchema, resolve, withDefaults } from "@vibestart/core";
import { registry } from "@vibestart/integrations";

import { CliError } from "#/errors.ts";
import { kindFlag } from "#/options.ts";

/** Apply frontend preferences only when they are compatible with the user's choices. */
export const noninteractiveDefaults = (choices: Choices): Choices => {
  const fixed = { ...withDefaults(registry, choices) };
  const { stacks } = resolve(registry, fixed);

  if (
    fixed.frontend === undefined &&
    stacks.every((stack) => stack.mode === "effect") &&
    stacks.some((stack) => stack.frontend === "react")
  ) {
    fixed.frontend = "react";
  }

  if (
    fixed.ui === undefined &&
    stacks.every((stack) => stack.ui !== undefined) &&
    stacks.some((stack) => stack.ui === "shadcn")
  ) {
    fixed.ui = "shadcn";
  }

  return fixed;
};

/**
 * Kinds left to decide, with each kind's remaining choices: those the kinds before them do not
 * determine, which are the kinds the interactive compose would ask.
 */
const openKinds = (stacks: readonly Stack[]) =>
  registry.kinds.flatMap((kind, index) => {
    const earlier = registry.kinds.slice(0, index);

    const byEarlier = Map.groupBy(stacks, (stack) =>
      JSON.stringify(earlier.map((k) => stack[k.id] ?? null))
    );

    const decides = [...byEarlier.values()].some(
      (group) => new Set(group.map((stack) => stack[kind.id] ?? null)).size > 1
    );

    const ids = [...new Set(stacks.map((stack) => stack[kind.id] ?? null))];

    return decides ? [{ ids, kind: kind.id }] : [];
  });

export const illegalStack = ({ fixes, violations }: Resolution) => {
  const flagFixes = fixes.map((fix) => ({
    changes: fix.changes,
    flags: fix.changes.map((change) => kindFlag(change.kind, change.to)),
  }));

  return new CliError(
    { code: "illegal-stack", fixes: flagFixes, violations },
    [
      "These choices leave no legal stack:",
      ...violations.map((violation) => `  ${violation.reason}`),
      "Change them to one of:",
      ...flagFixes.map((fix) => `  ${fix.flags.join(" ")}`),
    ].join("\n")
  );
};

export const incompleteStack = (stacks: readonly Stack[]) => {
  const open = openKinds(stacks).map(({ ids, kind }) => ({
    flags: ids.map((id) => kindFlag(kind, id)),
    kind,
    options: ids,
  }));

  return new CliError(
    { code: "incomplete-stack", open, stacks: stacks.length },
    [
      `These choices leave ${stacks.length} legal stacks. Choose:`,
      ...open.map(({ flags }) => `  ${flags.join(" | ")}`),
      "or start from a --recipe.",
    ].join("\n")
  );
};

const blueprintSchema = createBlueprintSchema(registry);
const recipeTimeoutMs = 15_000;

const readRecipe = async (source: string) => {
  if (/^https?:\/\//u.test(source)) {
    try {
      const response = await fetch(source, {
        signal: AbortSignal.timeout(recipeTimeoutMs),
      });

      if (!response.ok) {
        throw new CliError(
          { code: "invalid-recipe" },
          `Fetching ${source} returned ${response.status} ${response.statusText}.`
        );
      }

      return await response.text();
    } catch (error) {
      if (error instanceof CliError) {
        throw error;
      }

      const cause = error instanceof Error ? error.cause : undefined;
      const detail = cause instanceof Error ? ` (${cause.message})` : "";
      throw new CliError(
        { code: "invalid-recipe" },
        `Cannot read ${source}: ${String(error)}${detail}`,
        { cause: error }
      );
    }
  }

  try {
    const stats = await stat(source);

    const file = stats.isDirectory()
      ? path.join(source, "vibestart.jsonc")
      : source;

    return await readFile(file, "utf-8");
  } catch (error) {
    throw new CliError(
      { code: "invalid-recipe" },
      `Cannot read ${source}: ${String(error)}`
    );
  }
};

export const readBlueprint = async (source: string) => {
  const errors: ParseError[] = [];

  const data: unknown = parse(await readRecipe(source), errors, {
    allowTrailingComma: true,
  });

  if (errors.length > 0) {
    throw new CliError(
      { code: "invalid-recipe" },
      `${source} is not valid JSONC: ${errors.map((error) => `${printParseErrorCode(error.error)} at offset ${error.offset}`).join(", ")}.`
    );
  }

  return data;
};

export const loadRecipe = async (source: string) => {
  const result = blueprintSchema.safeParse(await readBlueprint(source));

  if (!result.success) {
    throw new CliError(
      { code: "invalid-recipe" },
      `${source} is not a VibeStart blueprint:\n${z.prettifyError(result.error)}`
    );
  }

  return result.data;
};
