# Deployment (Vercel + Neon)

1. **Create the database:** sign in to Neon, create a project, copy the pooled
   connection string.
2. **Push the repo to GitHub**, then import it in Vercel.
3. **Set environment variables** in Vercel (Production + Preview):
   - `DATABASE_URL` — the Neon connection string
   - `APP_PASSWORD` — your chosen password
   - `AUTH_SECRET` — `openssl rand -base64 32`
4. **Run migrations** against Neon from your machine:
   ```bash
   DATABASE_URL="<neon-url>" npm run db:migrate
   ```
5. **Deploy** — Vercel builds on push. Visit the URL, sign in with
   `APP_PASSWORD`.

## Notes
- The app is single-user; anyone with the password has full access. Use a
  strong password.
- Data export (JSON) ships in Plan 3.
