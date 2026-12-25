import type { ReleaseType } from "semver";
import {
  diff,
  gt,
  lte,
  major,
  maxSatisfying,
  minVersion,
  prerelease,
  rcompare,
  satisfies,
  valid,
} from "semver";

import type { Pin } from "#/deps/pins.ts";

/** Matches pnpm's default and generated `bunfig.toml` (`minimumReleaseAge = 86400`). */
const releaseAgeMs = 86_400_000;

export interface Packument {
  readonly distTags: Readonly<Record<string, string>>;
  readonly time: Readonly<Record<string, string>>;
  readonly versions: Readonly<
    Record<
      string,
      {
        readonly deprecated?: string | undefined;
        readonly dependencies?: Readonly<Record<string, string>> | undefined;
        readonly peerDependencies?:
          | Readonly<Record<string, string>>
          | undefined;
      }
    >
  >;
}

const isMature = (packument: Packument, version: string, cutoff: number) => {
  const published = packument.time[version];

  return published !== undefined && Date.parse(published) <= cutoff;
};

export interface Releases {
  readonly packument: (name: string) => Packument;
  readonly nodeLts: string;
  /** The ranges an Expo release names for the native modules it was built and tested with: its `bundledNativeModules.json`. */
  readonly expoModules: (
    expo: string
  ) => Promise<Readonly<Record<string, string>>>;
}

/**
 * A package follows `latest`, a prerelease its channel, a release ahead of `latest` the tags on its major,
 * Node.js its LTS; the rest follow another pin.
 */
type Rule =
  | "latest"
  | "prerelease channel"
  | "tag ahead of latest"
  | "Node.js LTS"
  | "Node.js major"
  | "@prisma/client"
  | "vite-plus"
  | "expo SDK";

export interface Target {
  readonly name: string;
  readonly current: string;
  readonly target: string;
  readonly rule: Rule;
  readonly bump: ReleaseType | null;
  readonly deprecated: string | undefined;
  readonly ranges: ReadonlyMap<string, string>;
}

const rangePattern =
  /^(?<prefix>(?:npm:(?:@[^/@]+\/)?[^/@]+@)?[\^~]?)(?<version>\d\S*)$/u;

const split = (range: string) => {
  const { prefix = "", version = "" } = rangePattern.exec(range)?.groups ?? {};

  if (valid(version) === null) {
    throw new Error(`${range} is not a version behind ^, ~, or an npm: alias`);
  }

  return { prefix, version };
};

interface Follower {
  readonly source: string;
  readonly rule: Rule;
  readonly version: (
    source: string,
    releases: Releases,
    cutoff: number
  ) => string | undefined;
}

const vitePlusVersion = (name: string): Follower => ({
  rule: "vite-plus",
  source: "vite-plus",
  version: (vitePlus, releases) => {
    const range =
      releases.packument("vite-plus").versions[vitePlus]?.dependencies?.[name];

    return range === undefined ? undefined : minVersion(range)?.version;
  },
});

const followers: ReadonlyMap<string, Follower> = new Map([
  [
    // Its types describe one Node.js major, the one projects run.
    "@types/node",
    {
      rule: "Node.js major",
      source: "node",
      version: (node, releases, cutoff) => {
        const packument = releases.packument("@types/node");

        return (
          maxSatisfying(
            Object.keys(packument.versions).filter((candidate) =>
              isMature(packument, candidate, cutoff)
            ),
            `${major(node)}.x`
          ) ?? undefined
        );
      },
    },
  ],
  [
    // Vite+ formats with its own oxfmt, and generated files must pass the formatter projects check with.
    "oxfmt",
    vitePlusVersion("oxfmt"),
  ],
  [
    // `vite` resolves to the Vite+ core, so a plugin that imports `vite` gets the one Vite+ runs.
    "vite",
    {
      rule: "vite-plus",
      source: "vite-plus",
      version: (vitePlus, releases) => {
        const range =
          releases.packument("vite-plus").versions[vitePlus]?.dependencies
            ?.vite;

        return range === undefined ? undefined : split(range).version;
      },
    },
  ],
  [
    // Ultracite enables rules from the Oxlint release it requires.
    "ultracite",
    {
      rule: "vite-plus",
      source: "vite-plus",
      version: (vitePlus, releases, cutoff) => {
        const oxlint = vitePlusVersion("oxlint").version(
          vitePlus,
          releases,
          cutoff
        );

        const packument = releases.packument("ultracite");

        const compatible = Object.entries(packument.versions)
          .filter(([candidate, { deprecated, peerDependencies }]) => {
            const range = peerDependencies?.oxlint;

            return (
              deprecated === undefined &&
              oxlint !== undefined &&
              range !== undefined &&
              satisfies(oxlint, range) &&
              isMature(packument, candidate, cutoff)
            );
          })
          .map(([version]) => version);

        return maxSatisfying(compatible, "*") ?? undefined;
      },
    },
  ],
  [
    // The generated Prisma 7 templates run `prisma generate` / `prisma migrate` against `@prisma/client`.
    // Keep `prisma` on `@prisma/client`'s major until the templates migrate to Prisma 8 contracts.
    "prisma",
    {
      rule: "@prisma/client",
      source: "@prisma/client",
      version: (client, releases, cutoff) => {
        const packument = releases.packument("prisma");

        return (
          maxSatisfying(
            Object.keys(packument.versions).filter(
              (candidate) =>
                packument.versions[candidate]?.deprecated === undefined &&
                isMature(packument, candidate, cutoff)
            ),
            `${major(client)}.x`
          ) ?? undefined
        );
      },
    },
  ],
  // @effect/vitest must load the same Vitest instance as the Vite+ runner.
  ["vitest", vitePlusVersion("vitest")],
]);

/** A prerelease's channel: `1.0.0-rc.4` is on `rc.#`, which `1.0.0-rc.5` shares and `1.0.0-rc.5-ab785fc` does not. */
const channelOf = (version: string) =>
  prerelease(version)
    ?.join(".")
    .replaceAll(/(?<=^|\.)\d+(?=\.|$)/gu, "#");

const newestStable = (
  version: string,
  packument: Packument,
  cutoff: number
) => {
  const { latest } = packument.distTags;

  if (
    latest !== undefined &&
    prerelease(latest) === null &&
    gt(latest, version) &&
    packument.versions[latest]?.deprecated === undefined &&
    isMature(packument, latest, cutoff)
  ) {
    return latest;
  }

  return latest === undefined ||
    prerelease(latest) !== null ||
    !gt(latest, version)
    ? undefined
    : Object.entries(packument.versions)
        .filter(
          ([candidate, { deprecated }]) =>
            deprecated === undefined &&
            valid(candidate) !== null &&
            prerelease(candidate) === null &&
            gt(candidate, version) &&
            lte(candidate, latest) &&
            isMature(packument, candidate, cutoff)
        )
        .map(([candidate]) => candidate)
        .toSorted(rcompare)[0];
};

const newest = (version: string, packument: Packument, cutoff: number) => {
  const { latest } = packument.distTags;
  const stable = newestStable(version, packument, cutoff);
  const channel = channelOf(version);

  if (channel === undefined && latest !== undefined && gt(version, latest)) {
    // Expo tags an SDK beta `next` with a stable-looking version while `latest` holds the previous SDK.
    const [top = version] = [
      version,
      ...Object.values(packument.distTags).filter(
        (tag) =>
          valid(tag) !== null &&
          prerelease(tag) === null &&
          major(tag) === major(version) &&
          isMature(packument, tag, cutoff)
      ),
    ].toSorted(rcompare);

    return { rule: "tag ahead of latest" as const, version: top };
  }

  if (channel === undefined) {
    return { rule: "latest" as const, version: stable ?? version };
  }

  const onChannel = Object.entries(packument.versions)
    .filter(
      ([candidate, { deprecated }]) =>
        deprecated === undefined &&
        valid(candidate) !== null &&
        channelOf(candidate) === channel &&
        isMature(packument, candidate, cutoff)
    )
    .map(([candidate]) => candidate);

  const [top = version] = [
    version,
    ...onChannel,
    ...(stable === undefined ? [] : [stable]),
  ].toSorted(rcompare);

  return { rule: "prerelease channel" as const, version: top };
};

const currentOf = (pin: Pin) =>
  [...pin.ranges.values()].toSorted((a, b) =>
    rcompare(split(a).version, split(b).version)
  )[0] ?? "";

/**
 * `selected` limits the move to the pins it names; a follower moves with its pin.
 * A package the Expo SDK bundles follows `expo` to the newest release in the range that SDK names,
 * as `expo install --fix` would, so the mobile app runs what Expo Go ships.
 */
export const targetsOf = async (
  pins: readonly Pin[],
  releases: Releases,
  selected: (name: string) => boolean = () => true,
  asOf = Date.now()
): Promise<readonly Target[]> => {
  const cutoff = asOf - releaseAgeMs;
  const targets = new Map<string, Target>();

  const settle = (pin: Pin, rule: Rule, next: string | undefined) => {
    const current = currentOf(pin);
    const { prefix, version } = split(current);
    const to = next ?? version;
    targets.set(pin.name, {
      bump: diff(version, to),
      current,
      deprecated:
        pin.name === "node" || prefix.startsWith("npm:")
          ? undefined
          : releases.packument(pin.name).versions[version]?.deprecated,
      name: pin.name,
      ranges: pin.ranges,
      rule,
      target: `${prefix}${to}`,
    });
  };

  for (const pin of pins.filter(({ name }) => !followers.has(name))) {
    const { version } = split(currentOf(pin));

    const { rule, version: next } =
      pin.name === "node"
        ? {
            rule: "Node.js LTS" as const,
            version: gt(releases.nodeLts, version) ? releases.nodeLts : version,
          }
        : newest(version, releases.packument(pin.name), cutoff);

    settle(pin, rule, selected(pin.name) ? next : undefined);
  }

  for (const pin of pins) {
    const follower = followers.get(pin.name);

    if (follower === undefined) {
      continue;
    }

    const followed = targets.get(follower.source);

    if (followed === undefined) {
      throw new Error(
        `${pin.name} follows ${follower.source}, which no file pins`
      );
    }

    if (!selected(pin.name) && !selected(followed.name)) {
      settle(pin, follower.rule, undefined);
      continue;
    }

    const next = follower.version(
      split(followed.target).version,
      releases,
      cutoff
    );

    if (next === undefined) {
      throw new Error(
        `No ${pin.name} goes with ${followed.name} ${followed.target}`
      );
    }

    settle(pin, follower.rule, next);
  }

  const expo = targets.get("expo");

  if (expo !== undefined) {
    const modules = await releases.expoModules(split(expo.target).version);

    for (const pin of pins) {
      const range = modules[pin.name];

      if (range === undefined) {
        continue;
      }

      if (!selected(pin.name) && !selected(expo.name)) {
        settle(pin, "expo SDK", undefined);
        continue;
      }

      const packument = releases.packument(pin.name);
      const versions = Object.keys(packument.versions);

      if (maxSatisfying(versions, range) === null) {
        throw new Error(
          `No ${pin.name} is in ${range}, the range expo ${expo.target} names`
        );
      }

      const next = maxSatisfying(
        versions.filter((candidate) => isMature(packument, candidate, cutoff)),
        range
      );

      settle(pin, "expo SDK", next ?? undefined);
    }
  }

  return pins.flatMap((pin) => targets.get(pin.name) ?? []);
};

export const isBehind = (target: Target) =>
  [...target.ranges.values()].some((range) => range !== target.target);
