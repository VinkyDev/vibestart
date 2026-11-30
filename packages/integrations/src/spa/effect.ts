import type { Context } from "@vibestart/core";
import { contribute, file } from "@vibestart/core";

import { replaceOnce, templateContent, templateFiles } from "#/templates.ts";
import { agentsMap, readmeLayers, readmeTagline } from "#/vite-plus/slots.ts";
import { homePage } from "#/web-pages.ts";

const spaFiles = (ctx: Context) => {
  const router = "apps/web/src/router.tsx";
  const home = "apps/web/src/routes/index.tsx";
  const source = templateContent(ctx, "spa/effect", router);

  return [
    ...templateFiles(ctx, "spa/effect", { except: [router] }),
    ...templateFiles(
      ctx,
      ctx.has("better-auth") ? "spa/effect-auth" : "spa/effect-public"
    ),
    file(
      router,
      ctx.has("better-auth")
        ? replaceOnce(
            replaceOnce(
              source,
              "import { routeTree }",
              'import { createSessionCache } from "#src/lib/session-cache.ts";\nimport { routeTree }',
              router
            ),
            "    routeTree,\n",
            "    routeTree,\n    context: { sessionCache: createSessionCache() },\n",
            router
          )
        : source
    ),
    ...homePage(ctx, home, true),
  ];
};

export const effectSpa = (ctx: Context) => [
  ...templateFiles(ctx, "spa/common", {
    except: ["apps/web/src/router.tsx"],
  }),
  ...spaFiles(ctx),
  contribute(agentsMap, {
    path: "apps/web",
    owns: `React SPA: TanStack Router file routes, Effect Atom clients${ctx.has("better-auth") ? ", Better Auth" : ""}, and browser tests`,
  }),
  contribute(readmeLayers, {
    layer: "Frontend",
    choice: "React 19, TanStack Router, Effect Atom, Tailwind CSS 4",
  }),
  contribute(readmeTagline, "Effect"),
];
