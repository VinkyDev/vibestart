import { diffIndices, mergeDiff3 } from "node-diff3";

import { mergeJson } from "#/merge-json.ts";

export interface FileChange {
  readonly path: string;
  readonly before: string | null;
  readonly after: string | null;
  readonly conflict: boolean;
}

const lines = (text: string) => text.replace(/\n$/u, "");

const normalize = (text: string | null) =>
  text?.replaceAll("\r\n", "\n") ?? null;

const conflictMarkers = (local: string, base: string | null, target: string) =>
  `${[
    "<<<<<<< project",
    lines(local),
    ...(base === null ? [] : ["||||||| previous template", lines(base)]),
    "=======",
    lines(target),
    ">>>>>>> target template",
  ].join("\n")}\n`;

/**
 * Absence is distinct from an empty file. Removed ownership never deletes user files. A conflict's
 * `after` keeps both sides in the file, with Git's markers; a file the project deleted gets the target back.
 */
export const mergeFile = (
  path: string,
  previous: string | null,
  before: string | null,
  next: string | null
): FileChange => {
  const base = normalize(previous);
  const local = normalize(before);
  const target = normalize(next);

  if (target === base || target === null || local === target) {
    return { after: before, before, conflict: false, path };
  }

  if (local === null) {
    return { after: next, before, conflict: base !== null, path };
  }

  const eol =
    /\r?\n/u.exec(before ?? "")?.[0] ?? /\r?\n/u.exec(next ?? "")?.[0];

  const change = (after: string, conflict = false): FileChange => ({
    after: eol === "\r\n" ? after.replaceAll("\n", eol) : after,
    before,
    conflict,
    path,
  });

  if (local === base) {
    return change(target);
  }

  if (base === null) {
    return change(conflictMarkers(local, base, target), true);
  }

  if (/\.jsonc?$/u.test(path)) {
    const merged = mergeJson(base, local, target);

    return change(
      merged.conflict ? conflictMarkers(local, base, target) : merged.result,
      merged.conflict
    );
  }

  const merged = mergeDiff3(
    local.split("\n"),
    base.split("\n"),
    target.split("\n"),
    {
      label: { a: "project", o: "previous template", b: "target template" },
    }
  );

  return change(merged.result.join("\n"), merged.conflict);
};

export const diffText = ({
  path,
  before,
  after,
}: Pick<FileChange, "path" | "before" | "after">) => {
  const changes = diffIndices(
    before?.split("\n") ?? [],
    after?.split("\n") ?? []
  );

  return [
    `--- ${before === null ? "/dev/null" : path}`,
    `+++ ${after === null ? "/dev/null" : path}`,
    ...changes.flatMap(
      ({ buffer1, buffer1Content, buffer2, buffer2Content }) => [
        `@@ -${buffer1[0] + 1},${buffer1[1]} +${buffer2[0] + 1},${buffer2[1]} @@`,
        ...buffer1Content.map((line) => `-${line}`),
        ...buffer2Content.map((line) => `+${line}`),
      ]
    ),
  ].join("\n");
};
