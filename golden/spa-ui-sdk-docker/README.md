# my-app

React · Docker, on [Vite+](https://viteplus.dev).

| Layer     | Choice                                                    |
| --------- | --------------------------------------------------------- |
| Frontend  | React 19, TanStack Router, TanStack Query, Tailwind CSS 4 |
| UI        | UI SDK in `packages/ui`                                   |
| Deploy    | Docker: nginx serving the static build                    |
| Toolchain | Vite+ (`vp`): dev, build, test, lint, format, type check  |

## Getting started

```sh
vp install
vp run dev
```

Open http://localhost:5173.

## Commands

```sh
vp run typegen    # route types; dev generates these automatically
vp check          # format, lint, type check
vp run knip       # unused files, exports, dependencies, and catalog entries
vp test           # unit tests (Vitest)
vp run test:e2e   # end-to-end tests (Playwright) in Chromium, against the dev server
vp run ready      # typegen + check + knip + test + test:e2e + production build
```

The first `vp run test:e2e` needs a browser: `cd apps/web && vp exec playwright install chromium`.

## Production

```sh
docker compose up --build
```

This serves the web app on http://localhost:3000. The image is nginx with the files `vp run build` writes to `apps/web/dist`; HTML navigation to a client-side route falls back to `index.html`. Missing assets and API paths return 404.
