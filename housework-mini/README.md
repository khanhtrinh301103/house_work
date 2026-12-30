# Housework Mini

Family chore app on Cloudflare: React + Vite (Workers Static Assets), Express API on Workers, D1, Cron every minute.

Specs live in `../document/`: Scope & Requirements v1.4, Architecture v0.2, Tech Stack v0.3, D1 Schema v0.2, Project Structure v0.1, and the approved UI in `housework-design/`.

## Run locally

```sh
npm install
npm run db:migrate:local   # applies migrations/0001_init.sql to local D1
npm run build              # web -> dist/ (served as static assets)
npm run dev:api            # Worker + API on http://localhost:8787
npm run dev                # Vite on http://localhost:5173, proxies /api to 8787
```

`GET /api/health` returns `{"ok":true}` when the Worker can reach D1.

## Auth API

| Call | Body | Result |
|---|---|---|
| `POST /api/auth/register` | `{username, password, confirm}` | 201 `{username}`, always role USER; 400 `{errors}` |
| `POST /api/auth/login` | `{username, password}` | 200 `{user}` + `hw_session` cookie (HttpOnly, 30 days); 400 `{errors}`; 401 `{msg}` |
| `POST /api/auth/logout` | `{}` | 204, session row deleted |
| `GET /api/auth/me` | | 200 `{user}` or 401 |

Passwords: PBKDF2-SHA256, 20k iterations (`src/worker/modules/auth/password.ts`); 100k cost 19–52 ms CPU, over the 10 ms Workers Free limit. Sessions: only the SHA-256 of the token is stored.

Make someone Admin (Developer only, no in-app way):

```sh
npx wrangler d1 execute housework --remote --command "UPDATE users SET role='ADMIN' WHERE username='<name>'"
```

## Deploy

1. `npx wrangler d1 create housework` and put the printed id into `wrangler.jsonc`.
2. `npx wrangler d1 migrations apply housework --remote`
3. `npm run deploy`
