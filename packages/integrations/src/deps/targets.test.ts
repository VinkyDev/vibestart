import { describe, expect, it } from "vite-plus/test";

import type { Pin } from "#/deps/pins.ts";
import { packumentSchema } from "#/deps/releases.ts";
import type { Packument, Releases } from "#/deps/targets.ts";
import { isBehind, targetsOf } from "#/deps/targets.ts";

const matureTime = "2026-01-01T00:00:00.000Z";

const timesFor = (versions: readonly string[]) =>
  Object.fromEntries(versions.map((version) => [version, matureTime]));

const packument = (
  latest: string,
  versions: readonly string[],
  dependencies: Readonly<Record<string, Record<string, string>>> = {}
): Packument => {
  const all = [latest, ...versions];

  return {
    distTags: { latest },
    time: timesFor(all),
    versions: Object.fromEntries(
      all.map((version) => [version, { dependencies: dependencies[version] }])
    ),
  };
};

const expoModules = new Map([
  [
    "58.0.7",
    {
      react: "19.3.0",
      "react-native": "0.88.0-rc.4",
      "expo-router": "~58.0.17",
    },
  ],
  [
    "58.0.9",
    {
      react: "19.3.1",
      "react-native": "0.88.0",
      "expo-router": "~58.0.19",
    },
  ],
]);

const releases: Releases = {
  expoModules: async (expo) => {
    await Promise.resolve();
    const modules = expoModules.get(expo);

    if (modules === undefined) {
      throw new Error(`no fixture for expo ${expo}`);
    }

    return modules;
  },
  nodeLts: "24.22.0",
  packument: (name) => {
    const found = {
      "@types/node": packument("26.1.0", ["24.13.6", "24.19.0", "26.0.0"]),
      "@prisma/client": packument("7.10.1", ["7.10.0"]),
      prisma: packument("8.0.1", ["7.10.0", "7.10.1"]),
      "drizzle-orm": packument("0.45.3", [
        "1.0.0-rc.4",
        "1.0.0-rc.5",
        "1.0.0-rc.6-ab785fc",
      ]),
      electron: packument("44.5.1", ["44.4.5", "45.0.0-beta.1"]),
      "electron-builder": packument("26.15.3", ["26.17.0"]),
      nitro: packument("3.0.260903-beta", ["3.0.260910-beta", "3.0.0-alpha.9"]),
      expo: packument("58.0.9", ["58.0.7"]),
      "expo-router": packument("58.0.19", ["58.0.17", "58.0.18", "58.1.0"]),
      oxfmt: packument("0.71.0", ["0.70.0"]),
      react: packument("19.4.0", ["19.3.0", "19.3.1"]),
      "react-native": packument("0.89.0", ["0.88.0-rc.4", "0.88.0"]),
      ultracite: {
        distTags: { latest: "8.3.2" },
        time: timesFor(["8.3.1", "8.3.2", "8.3.3", "8.4.0-beta.1"]),
        versions: {
          "8.3.1": { peerDependencies: { oxlint: "^1.94.0" } },
          "8.3.2": { peerDependencies: { oxlint: "^1.95.0" } },
          "8.3.3": {
            deprecated: "Withdrawn",
            peerDependencies: { oxlint: "^1.94.0" },
          },
          "8.4.0-beta.1": { peerDependencies: { oxlint: "^1.94.0" } },
        },
      },
      vitest: packument("5.1.2", ["5.1.0", "5.1.1"]),
      "vite-plus": packument("1.1.0", ["1.0.0"], {
        "1.0.0": {
          oxfmt: "=0.70.0",
          oxlint: "=1.94.0",
          vite: "npm:@voidzero-dev/vite-plus-core@1.0.0",
          vitest: "5.1.0",
        },
        "1.1.0": {
          oxfmt: "=0.71.0",
          oxlint: "=1.95.0",
          vite: "npm:@voidzero-dev/vite-plus-core@1.1.0",
          vitest: "5.1.1",
        },
      }),
    }[name];

    if (found === undefined) {
      throw new Error(`no fixture for ${name}`);
    }

    return found;
  },
};

const pin = (name: string, ...ranges: readonly string[]): Pin => ({
  name,
  ranges: new Map(ranges.map((range, index) => [`file-${index}`, range])),
});

const targetOf = async (
  pins: readonly Pin[],
  name: string,
  selected?: (name: string) => boolean
) => {
  const targets = await targetsOf(pins, releases, selected);

  return targets.find((target) => target.name === name)?.target;
};

const vitePlusOnly = (name: string) => name === "vite-plus";
const oxfmtOnly = (name: string) => name === "oxfmt";
const reactOnly = (name: string) => name === "react";

describe("where a pin moves", () => {
  it("moves a package to its latest release, keeping how the range is written", async () => {
    await expect(
      targetOf([pin("electron", "^44.4.5")], "electron")
    ).resolves.toBe("^44.5.1");
    await expect(
      targetOf([pin("electron", "~44.4.5")], "electron")
    ).resolves.toBe("~44.5.1");
    await expect(
      targetOf([pin("electron", "44.4.5")], "electron")
    ).resolves.toBe("44.5.1");
  });

  it("moves a pin ahead of `latest` to the newest stable tag on its major", async () => {
    await expect(
      targetOf([pin("electron-builder", "^26.17.0")], "electron-builder")
    ).resolves.toBe("^26.17.0");

    // Expo tags an SDK beta `next` while `latest` holds the previous SDK.
    const beta: Releases = {
      ...releases,
      expoModules: async () => {
        await Promise.resolve();

        return {};
      },
      packument: () => ({
        distTags: {
          canary: "58.0.0-canary-20260909-ea7a89a",
          latest: "57.0.27",
          next: "58.0.8",
          "sdk-57": "57.0.27",
        },
        time: timesFor(["57.0.27", "58.0.7", "58.0.8"]),
        versions: { "57.0.27": {}, "58.0.7": {}, "58.0.8": {} },
      }),
    };

    await expect(
      targetsOf([pin("expo", "58.0.7")], beta)
    ).resolves.toMatchObject([{ target: "58.0.8" }]);
  });

  it("keeps a prerelease pin on its channel until a stable release passes it", async () => {
    await expect(
      targetOf([pin("drizzle-orm", "1.0.0-rc.4")], "drizzle-orm")
    ).resolves.toBe("1.0.0-rc.5");
    await expect(
      targetOf([pin("nitro", "3.0.260903-beta")], "nitro")
    ).resolves.toBe("3.0.260910-beta");

    const released: Releases = {
      ...releases,
      packument: () => packument("1.0.0", ["1.0.0-rc.5"]),
    };

    await expect(
      targetsOf([pin("drizzle-orm", "1.0.0-rc.4")], released)
    ).resolves.toMatchObject([{ target: "1.0.0" }]);
  });

  it("moves Node.js to its newest LTS release, and its types to that major", async () => {
    const pins = [pin("node", "24.21.0"), pin("@types/node", "^24.13.6")];

    await expect(targetOf(pins, "node")).resolves.toBe("24.22.0");
    await expect(targetOf(pins, "@types/node")).resolves.toBe("^24.19.0");
  });

  it("keeps prisma on @prisma/client's major instead of jumping to an incompatible major", async () => {
    const pins = [pin("@prisma/client", "^7.10.0"), pin("prisma", "^7.10.0")];

    await expect(targetOf(pins, "@prisma/client")).resolves.toBe("^7.10.1");
    await expect(targetOf(pins, "prisma")).resolves.toBe("^7.10.1");
  });

  it("moves oxfmt, the vite core, and Vitest to the versions Vite+ runs", async () => {
    const pins = [
      pin("vite-plus", "1.0.0"),
      pin("oxfmt", "0.70.0"),
      pin("vite", "npm:@voidzero-dev/vite-plus-core@1.0.0"),
      pin("vitest", "5.1.0"),
    ];

    await expect(targetOf(pins, "vite-plus")).resolves.toBe("1.1.0");
    await expect(targetOf(pins, "oxfmt")).resolves.toBe("0.71.0");
    await expect(targetOf(pins, "vite")).resolves.toBe(
      "npm:@voidzero-dev/vite-plus-core@1.1.0"
    );
    await expect(targetOf(pins, "vitest")).resolves.toBe("5.1.1");
  });

  it("only moves Ultracite once Vite+ bundles a compatible Oxlint", async () => {
    const pins = [pin("vite-plus", "1.0.0"), pin("ultracite", "8.3.1")];

    await expect(
      targetOf(pins, "ultracite", (name) => name === "ultracite")
    ).resolves.toBe("8.3.1");
    await expect(targetOf(pins, "ultracite", vitePlusOnly)).resolves.toBe(
      "8.3.2"
    );
  });

  it("moves only the selected pins, and the pins that follow them", async () => {
    const pins = [
      pin("electron", "^44.4.5"),
      pin("vite-plus", "1.0.0"),
      pin("oxfmt", "0.70.0"),
    ];

    await expect(targetOf(pins, "electron", vitePlusOnly)).resolves.toBe(
      "^44.4.5"
    );
    await expect(targetOf(pins, "oxfmt", vitePlusOnly)).resolves.toBe("0.71.0");
    // A follower on its own moves to what the pin it follows runs now.
    await expect(targetOf(pins, "vite-plus", oxfmtOnly)).resolves.toBe("1.0.0");
    await expect(targetOf(pins, "oxfmt", oxfmtOnly)).resolves.toBe("0.70.0");
    await expect(targetOf(pins, "oxfmt", () => false)).resolves.toBe("0.70.0");
  });

  it("moves a package the Expo SDK bundles to the newest release in the range that SDK names", async () => {
    const pins = [
      pin("expo", "58.0.7"),
      pin("react", "19.3.0"),
      pin("react-native", "0.88.0-rc.4"),
      pin("expo-router", "~58.0.17"),
    ];

    await expect(targetOf(pins, "react")).resolves.toBe("19.3.1");
    await expect(targetOf(pins, "react-native")).resolves.toBe("0.88.0");
    await expect(targetOf(pins, "expo-router")).resolves.toBe("~58.0.19");
    // Without expo moving, a bundled package stays where the SDK it runs with puts it.
    await expect(targetOf(pins, "react", reactOnly)).resolves.toBe("19.3.0");
    await expect(targetOf(pins, "expo-router", reactOnly)).resolves.toBe(
      "~58.0.17"
    );
  });

  it("counts a pin its files disagree on as behind, toward the higher range", async () => {
    const targets = await targetsOf(
      [pin("electron", "^44.5.1", "^44.4.5")],
      releases
    );

    const behind = targets.filter(isBehind).map(({ target }) => target);

    expect(behind).toStrictEqual(["^44.5.1"]);
  });

  it("holds back releases younger than 24 hours and picks the newest mature release", async () => {
    const asOf = Date.parse("2026-12-07T08:00:00.000Z");

    const aged: Releases = {
      ...releases,
      packument: (name) =>
        ({
          "drizzle-orm": {
            distTags: { latest: "0.45.3" },
            time: {
              "0.45.3": "2026-12-01T00:00:00.000Z",
              "1.0.0-rc.4": "2026-12-02T00:00:00.000Z",
              "1.0.0-rc.5": "2026-12-07T00:00:00.000Z",
            },
            versions: {
              "0.45.3": {},
              "1.0.0-rc.4": {},
              "1.0.0-rc.5": {},
            },
          },
          "fumadocs-mdx": {
            distTags: { latest: "16.0.0" },
            time: {
              "15.6.4": "2026-11-20T00:00:00.000Z",
              "15.6.6": "2026-12-04T20:00:00.000Z",
              "16.0.0": "2026-12-07T05:00:00.000Z",
            },
            versions: {
              "15.6.4": {},
              "15.6.6": {},
              "16.0.0": {},
            },
          },
          "solid-js": {
            distTags: { latest: "2.0.5" },
            time: {
              "2.0.4": "2026-11-25T00:00:00.000Z",
              "2.0.5": "2026-12-06T10:00:00.000Z",
            },
            versions: {
              "2.0.4": {},
              "2.0.5": {},
            },
          },
        })[name] ?? releases.packument(name),
    };

    const targets = await targetsOf(
      [
        pin("fumadocs-mdx", "^15.6.4"),
        pin("solid-js", "2.0.4"),
        pin("drizzle-orm", "1.0.0-rc.4"),
      ],
      aged,
      undefined,
      asOf
    );

    expect(targets.map(({ name, target }) => [name, target])).toStrictEqual([
      ["fumadocs-mdx", "^15.6.6"],
      ["solid-js", "2.0.4"],
      ["drizzle-orm", "1.0.0-rc.4"],
    ]);
  });

  it("rejects registry metadata without publication times and treats missing version times as immature", async () => {
    expect(() =>
      packumentSchema.parse({
        "dist-tags": { latest: "1.0.0" },
        versions: { "1.0.0": {} },
      })
    ).toThrow(/expected record, received undefined/u);

    const missingVersionTime: Releases = {
      ...releases,
      packument: () => ({
        distTags: { latest: "2.0.5" },
        time: { "2.0.4": matureTime },
        versions: { "2.0.4": {}, "2.0.5": {} },
      }),
    };

    await expect(
      targetsOf([pin("solid-js", "2.0.4")], missingVersionTime)
    ).resolves.toMatchObject([{ target: "2.0.4" }]);
  });

  it("keeps an Expo module on its current pin when every matching release is younger than 24 hours", async () => {
    const asOf = Date.parse("2026-12-07T08:00:00.000Z");

    const immatureModule: Releases = {
      ...releases,
      packument: (name) =>
        name === "expo-router"
          ? {
              distTags: { latest: "58.0.19" },
              time: {
                "58.0.17": "2026-11-20T00:00:00.000Z",
                "58.0.19": "2026-12-07T06:00:00.000Z",
              },
              versions: {
                "58.0.17": {},
                "58.0.19": {},
              },
            }
          : releases.packument(name),
    };

    const targets = await targetsOf(
      [pin("expo", "58.0.9"), pin("expo-router", "~58.0.17")],
      immatureModule,
      undefined,
      asOf
    );

    expect(targets.map(({ name, target }) => [name, target])).toStrictEqual([
      ["expo", "58.0.9"],
      ["expo-router", "~58.0.17"],
    ]);
  });
});
