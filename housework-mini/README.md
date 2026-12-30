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

## Deploy

1. `npx wrangler d1 create housework` and put the printed id into `wrangler.jsonc`.
2. `npx wrangler d1 migrations apply housework --remote`
3. `npm run deploy`
