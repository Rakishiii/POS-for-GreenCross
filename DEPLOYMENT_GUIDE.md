# Resume Demo Deployment Guide

This project was prepared for a hosted demo deployment by switching the Prisma datasource from SQLite to PostgreSQL and making backup paths more deployment-friendly.

## 1. Create a PostgreSQL database

Use Supabase, Railway, Neon, or any Postgres provider.

After creating the DB, copy the connection string in this form:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"
```

## 2. Add environment variables

Create a `.env` file from `.env.example` and replace the placeholder values:

```env
DATABASE_URL="postgresql://..."
NEXT_PUBLIC_APP_URL="https://your-app.vercel.app"
ADMIN_UNLOCK_SECRET="set-a-strong-secret"
BACKUP_DIR="/tmp/pharmacy-pos-backups"
NODE_ENV="production"
```

## 3. Run Prisma migration

Local development:

```bash
npx prisma migrate dev
```

Production deployment after Prisma is connected to the cloud DB:

```bash
npx prisma migrate deploy
```

## 4. Deploy to Vercel

1. Push the repo to GitHub.
2. Import the repo in Vercel.
3. Add the environment variables.
4. Set framework to Next.js.
5. Deploy.

## 5. Known deployment considerations

- The app uses browser localStorage and IndexedDB for session/offline state. This is fine for a demo app.
- Backup features depend on local filesystem and should be considered demo-only unless you add cloud storage.
- The app is designed as a local business system, so a public live deployment should be treated as a portfolio/demo deployment, not a production pharmacy platform.

## 6. What was changed for deployment readiness

- `prisma/schema.prisma` now uses PostgreSQL with `env("DATABASE_URL")`.
- `package.json` now includes `prisma:deploy` and a build step that runs Prisma generation before Next build.
- `lib/backup-path.ts` now falls back to `/tmp` when running in Vercel/Netlify-like environments.
- `.env.example` was created as a template.

## 7. Verification

The schema was validated successfully with a Postgres connection string using:

```bash
npx prisma validate
```

This returned: "The schema at prisma\schema.prisma is valid 🚀".
