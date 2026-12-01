import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { Config, Effect, Layer } from "effect";
import {
  HttpRouter,
  HttpServerRespondable,
  HttpServerResponse,
  HttpStaticServer,
} from "effect/http";

import { Routes } from "@my-app/api";
import { Auth } from "@my-app/auth";
import { Database } from "@my-app/db";

const publicDir = fileURLToPath(new URL("public", import.meta.url));

// The production image serves the web build beside the API; in development Vite serves it and proxies here.
const StaticRoutes = existsSync(publicDir)
  ? Layer.effectDiscard(
      Effect.gen(function* () {
        const router = yield* HttpRouter.HttpRouter;
        const serveAsset = yield* HttpStaticServer.make({ root: publicDir });

        const serveSpa = yield* HttpStaticServer.make({
          root: publicDir,
          spa: true,
        });

        yield* router.add("GET", "/*", (request) => {
          if (/^\/(?:api|rpc)(?:[/?]|$)/u.test(request.url)) {
            return Effect.succeed(
              HttpServerResponse.text("Not Found", { status: 404 })
            );
          }

          const serve = /^\/assets(?:[/?]|$)/u.test(request.url)
            ? serveAsset
            : serveSpa;

          return serve.pipe(Effect.catch(HttpServerRespondable.toResponse));
        });
      })
    )
  : Layer.empty;

const HttpLive = HttpRouter.serve(Layer.mergeAll(Routes, StaticRoutes)).pipe(
  Layer.provide([Database.layerConfig, Auth.layerConfig]),
  Layer.provide(
    NodeHttpServer.layerConfig(createServer, {
      port: Config.Port("PORT").pipe(Config.withDefault(3000)),
    })
  )
);

NodeRuntime.runMain(Layer.launch(HttpLive));
