import {
  HeadContent,
  Outlet,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { ThemeProvider } from "next-themes";

import { Toaster } from "@my-app/ui/components/sonner";

import { Header } from "#src/components/header.tsx";
import type { createSessionCache } from "#src/lib/session-cache.ts";

interface RouterContext {
  sessionCache: ReturnType<typeof createSessionCache>;
}

const RootLayout = () => (
  <ThemeProvider
    attribute="class"
    defaultTheme="system"
    disableTransitionOnChange
    scriptProps={{ type: "application/json" }}
  >
    <HeadContent />
    <div className="grid min-h-svh grid-rows-[auto_1fr]">
      <Header />
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        <Outlet />
      </main>
    </div>
    <Toaster richColors />
    <TanStackRouterDevtools position="bottom-left" />
  </ThemeProvider>
);

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async ({ context }) => ({
    session: await context.sessionCache.get(),
  }),
  head: () => ({
    meta: [{ title: "my-app" }],
  }),
  component: RootLayout,
});
