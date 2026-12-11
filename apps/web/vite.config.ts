import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import mdx from "fumadocs-mdx/vite";
import type { Environment, Plugin } from "vite-plus";
import { defineConfig } from "vite-plus";

import { vibestart } from "./plugin/index.ts";
import * as docsConfig from "./source.config.ts";

type TransformObject = Exclude<
  Plugin["transform"],
  ((...args: never[]) => void) | undefined
>;

const isTransformObject = (
  transform: Plugin["transform"]
): transform is TransformObject =>
  typeof transform === "object" && transform !== null && "handler" in transform;

const withServerConsumer = (environment: Environment): Environment =>
  new Proxy(environment, {
    get: (target, property) => {
      if (property === "config") {
        return {
          ...target.config,
          consumer: "server",
        };
      }

      if (property === "logger") {
        return target.logger;
      }

      if (property === "mode") {
        return target.mode;
      }

      if (property === "name") {
        return target.name;
      }

      throw new Error(
        `Unexpected environment property in fumadocs-mdx macro: ${String(property)}`
      );
    },
  });

/**
 * The Studio is a client-only SPA with no server environment, so `loader()` runs in the browser and needs
 * the full macro collection instead of the client-only stub that `fumadocs-mdx/vite` emits when
 * `environment.config.consumer === "client"`.
 */
const spaMdx = (): Plugin[] => {
  const plugins = mdx(docsConfig);

  const macroPlugin = plugins.find(
    (plugin) => plugin.name === "fumadocs-mdx:macro"
  );

  if (macroPlugin === undefined) {
    return plugins;
  }

  return [
    ...plugins,
    {
      name: "vibestart:fumadocs-mdx-spa",
      configResolved() {
        const { transform } = macroPlugin;

        if (isTransformObject(transform)) {
          const original = transform.handler;

          transform.handler = async function handler(code, id, options) {
            const environment = withServerConsumer(this.environment);

            return await original.call(
              { ...this, environment },
              code,
              id,
              options
            );
          };
        }
      },
    },
  ];
};

export default defineConfig({
  plugins: [
    paraglideVitePlugin({
      emitGitIgnore: false,
      emitPrettierIgnore: false,
      emitReadme: false,
      emitTsDeclarations: true,
      outdir: `${import.meta.dirname}/src/paraglide`,
      // The output is checked in so `vp check` runs without a build, so dev and build must emit the same
      // structure. At this message count, one module per locale costs less than one directory per message.
      outputStructure: "locale-modules",
      project: `${import.meta.dirname}/project.inlang`,
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
    }),
    vibestart(),
    // Only the index the app imports: the pages and their frontmatter, with bodies loaded on demand.
    spaMdx(),
    tanstackRouter({ autoCodeSplitting: true, target: "react" }),
    react({ compiler: true }),
    tailwindcss(),
  ],
  test: {
    name: "web",
    testTimeout: 180_000,
  },
});
