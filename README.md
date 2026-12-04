# Sample Tracker

Track product / garment samples from request to approval: who's working on what, what's due, what's late, what was dispatched and how, with a full history of every status change.

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS v4 · MongoDB (Mongoose) on Railway · deployed on Vercel.

## Features

- **Auth:** email + password, httpOnly JWT session cookie, bcrypt hashing. The first account becomes **admin**.
- **Dashboard:** open / overdue / awaiting feedback / approved counts, overdue list, due-this-week list, status and type breakdowns, recent activity.
- **Samples:** create, edit and delete; auto codes (`SMP-00001`); type, priority, quantity, colour, size, buyer, style no., due date, assignee, courier, tracking number and notes.
- **Status workflow:** Requested → In Progress → Ready → Dispatched → Approved / Rejected / Revision Needed / Cancelled, each with an optional comment, logged in a timeline.
- **List view:** search, filter by status / type / priority, tabs (All, Open, Overdue, Assigned to me), pagination, **CSV export** of the current filter.
- **Team (admin):** change roles, enable / disable accounts.
- **`/api/health`:** checks the MongoDB connection (handy after deploying).

## Project structure

```
src/
  proxy.ts                  # optimistic auth redirect (cookie only), formerly middleware
  actions/                  # Server Actions: auth, samples, users
  app/
    (auth)/login, register  # public pages
    (app)/dashboard, samples, samples/new, samples/[id], samples/[id]/edit, users
    api/health              # DB health check
    api/samples/export      # CSV download
    api/auth/signout        # clears stale session cookies
  components/               # UI (Tailwind) + client components (forms, filters, nav)
  lib/
    db.ts                   # cached Mongoose connection (serverless safe)
    models/                 # User, Sample, Counter
    dal.ts                  # getCurrentUser / requireUser / requireAdmin
    samples.ts              # queries -> plain DTOs
    validations.ts          # Zod schemas
    constants.ts            # statuses, sample types, priorities (edit to fit your workflow)
```

## 1. Create the database on Railway

1. In [Railway](https://railway.com), click **New Project → Deploy MongoDB** (or **+ Create → Database → MongoDB** in an existing project).
2. Open the MongoDB service → **Variables** and copy **`MONGO_PUBLIC_URL`**. It looks like
   `mongodb://mongo:<password>@<something>.proxy.rlwy.net:<port>`.
   - Use the **public** URL. `mongodb.railway.internal` only works for services running inside Railway, so Vercel can't reach it.
3. Add `/?authSource=admin` to the end, giving
   `mongodb://mongo:<password>@<something>.proxy.rlwy.net:<port>/?authSource=admin`.

The database (`MONGODB_DB`, default `sample-tracker`) and its collections are created automatically on first use.

## 2. Run locally

```bash
npm install
# edit .env.local and paste your Railway URL into MONGODB_URI
npm run dev
```

Open http://localhost:3000, create the first account (it becomes the admin), then check http://localhost:3000/api/health.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | yes | Railway `MONGO_PUBLIC_URL` + `/?authSource=admin` |
| `MONGODB_DB` | no | Database name (default `sample-tracker`) |
| `SESSION_SECRET` | yes | 32+ random chars: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `ALLOW_REGISTRATION` | no | `true` (default) lets anyone sign up at `/register`; set `false` once your team has joined. Registration always works while the database has no users. |
| `APP_TIMEZONE` | no | IANA zone for displayed times, e.g. `Europe/London`, `Asia/Karachi` (default `UTC`) |

`.env.local` holds your local values and is git-ignored. `.env.example` is the committed template.

## 3. Deploy to Vercel

1. Push the project to GitHub, GitLab or Bitbucket:
   ```bash
   git init && git add . && git commit -m "Initial commit"
   git remote add origin <your-repo-url> && git push -u origin main
   ```
2. In Vercel, **Add New → Project**, import the repo. The framework is detected as Next.js, so there's nothing to change.
3. Under **Environment Variables** add `MONGODB_URI`, `SESSION_SECRET` (generate a **new** one for production), and optionally `MONGODB_DB`, `ALLOW_REGISTRATION` and `APP_TIMEZONE`.
4. Click **Deploy**, then visit `https://<your-app>.vercel.app/api/health`. It should return `"database": "connected"`.

**Tips**

- **Latency:** put the Vercel functions in the same region as the Railway database (Vercel → Project → Settings → Functions → Region). For example, Railway US East pairs with Vercel `iad1`, and Railway EU West (Amsterdam) pairs with `ams1` or `fra1`.
- **Connection limits:** Railway's TCP proxy works fine with Vercel. The app reuses one connection pool per function instance and calls `attachDatabasePool` so idle connections close cleanly on Fluid compute.
- After changing environment variables in Vercel, **redeploy** for them to take effect.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint |

## Customising

- **Sample types, statuses, priorities:** `src/lib/constants.ts`. `OPEN_STATUSES` controls what counts towards "overdue".
- **Sample fields:** `src/lib/models/sample.ts` (schema), `src/lib/validations.ts` (form validation), `src/components/samples/sample-form.tsx` (form UI).
