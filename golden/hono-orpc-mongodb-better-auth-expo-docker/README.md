# my-app

Hono · oRPC · MongoDB · Mongoose · Better Auth · Expo · Node · Docker, on [Vite+](https://viteplus.dev).

| Layer     | Choice                                                         |
| --------- | -------------------------------------------------------------- |
| Backend   | Hono on Node.js 26                                             |
| API       | oRPC (end-to-end types, no codegen) plus OpenAPI at `/api`     |
| Database  | MongoDB 8, Mongoose 9                                          |
| Auth      | Better Auth, email and password, sessions in MongoDB           |
| Mobile    | Expo SDK 58 with Expo Router and Uniwind (Tailwind CSS 4)      |
| Deploy    | Docker: one self-contained image, no `node_modules` at runtime |
| Toolchain | Vite+ (`vp`): dev, build, test, lint, format, type check       |

## Getting started

```sh
vp install
docker compose up -d db   # or point DATABASE_URL at any MongoDB
vp run db:migrate
vp run dev
vp run dev:mobile         # in a second terminal
```

The API listens on http://localhost:3000. API docs are at http://localhost:3000/api.

`vp run dev:mobile` prints a QR code: scan it with Expo Go on a phone on the same network as this machine, or press `i` or `a` for a simulator. The app reaches the server on port 3000 of this machine, so let the firewall pass it; a release build takes the server's origin from `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`.

## Environment

Each app loads the `.env` in its directory. Project creation wrote them with the values below and generated a unique `BETTER_AUTH_SECRET`. Git ignores these files. For a fresh clone, recreate them from these examples and fill in the empty `BETTER_AUTH_SECRET` with the output of `openssl rand -base64 32`; the server rejects an unset secret.

`apps/server/.env`

```dotenv
DATABASE_URL=mongodb://localhost:27017/my_app
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=
NODE_ENV=development
PORT=3000
```

`apps/mobile/.env`

```dotenv
# The API origin of a release build. Leave it empty in development: the app reaches the server
# on the machine Metro runs on, at port 3000.
EXPO_PUBLIC_API_URL=
```

## Commands

```sh
vp check       # format, lint, type check
vp run knip    # unused files, exports, dependencies, and catalog entries
vp test        # unit and integration tests (Vitest)
vp run ready   # check + knip + test + production build
```

## Database

Edit a schema in `packages/db/src/schema/`. A new field is optional or has a default, so existing documents still read. Run the command below after adding indexes. Remove obsolete indexes explicitly.

```sh
vp run db:migrate   # builds the indexes the schemas declare
```

## Production

On the first deployment, run `openssl rand -base64 32` and save the result as `BETTER_AUTH_SECRET=<value>` in the git-ignored `.env` beside `docker-compose.yml`. Compose reads it on every deployment. Keep the same value when redeploying.

```sh
docker compose up --build
```

This starts MongoDB, runs migrations once, then serves the API on http://localhost:3000.

The image runs two entry points from the same build:

- `node dist/migrate.mjs` applies pending migrations and exits;
- `node dist/index.mjs` serves `/rpc`, `/api`, and `/api/auth`.

Both read `DATABASE_URL`, `BETTER_AUTH_URL` (the public origin), and `BETTER_AUTH_SECRET`; the server also reads `PORT` (default `3000`).
