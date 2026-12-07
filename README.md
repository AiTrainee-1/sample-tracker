# UK Textiles · Sample Tracker

Sample-order tracking (TNA), stage follow-up and sample-to-bulk conversion for a Tiruppur knitwear exporter.

**Stack:** Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind CSS v4 · MongoDB (Mongoose, GridFS for files) on Railway · Nodemailer (Gmail SMTP) · Recharts · Motion · deployed on Vercel.

## Three logins

| Portal | Who | What |
| --- | --- | --- |
| **Admin** (`/admin`) | The administrator from `.env` | Creates and manages MD and merchandiser users. Sets up Gmail follow-up emails (`/admin/email`). Views and manages every sample order. Also has every MD monitoring view: Overview, TNA Sheet, Monitor and Bulk Conversion. |
| **Merchandiser** (`/sample-orders`) | Merchandisers | **Sample Orders** (create, with tech pack and per-order stages) · **Buyers** · **Sample Order Status** (Done → forward, Delay, Remarks for every stage) · **Bulk Conversion** · **Notifications** · **Chat** |
| **MD** (`/md`) | Managing Director | **Overview** dashboard · **Sample Orders** · **TNA Sheet** (planned vs actual, delays with reasons, remarks, progress) · **Monitor** (orders not followed up, stages not updated, delayed / pending / overdue) · **Bulk Conversion** · **Chat** · **Users**. The MD can email the responsible merchandiser about any order or stage. |

Everything is connected: a merchandiser's update shows up at once on the MD's TNA, Monitor and Overview.

## How a sample order works

1. **Create:** order name, buyer, IO number, colour, style, description, season, tech pack files and delivery date. Choose the category: **Proto** (3–7 pcs) or **SMS** (15–20 pcs). Choose the fabric: **Regular** (8–10 days) or **Special** (15–18 days).
2. **Stages:** the 19 default stages are pre-filled. Stage 5, Fabric Side, has the sub-stages Yarn PO, Knitting and Dyeing. None are mandatory. You can reorder, remove, rename, change the days, or add your own stages. Each stage is timed from the stages it follows ("Starts after"), or from the order date. Planned dates are calculated automatically when the order is saved.
3. **Update** (Sample Order Status), stage by stage:
   - **Done:** record the completion date. Optionally **forward to the next stage**, which starts it.
   - **Delay:** enabled only once a stage is overdue. Done stays blocked until the merchandiser records a reason and the extra days needed. Those days move that stage and every stage that depends on it.
   - **Remarks:** status notes, issues or complaints for any stage.
   - **Costing Sheet:** upload the costing sheet and related documents.
4. **Bulk conversion:** once the Costing Sheet is done, Order Confirmation starts the 45-day buyer-response window. Each order then moves through awaiting response → response received → converted or rejected.

The stage library and timelines are in `src/lib/domain.ts` (`STAGE_LIBRARY`). The planning rules are in `src/lib/stages.ts`.

## Email follow-ups (Gmail)

In **Admin → Gmail Follow-ups**, enter a Gmail address and a **Gmail App Password**: Google Account → Security → 2-Step Verification → App passwords. The App Password is stored encrypted.

Every morning (Vercel Cron, about 9:00 AM IST, see `vercel.json`) each merchandiser gets a personalised email listing their overdue, due-today and due-soon stages and the buyer responses that are due. The same reminders also appear in their Notifications. The admin can also send the follow-ups manually. MD questions about a stage are emailed with **Reply-To** set to the MD.

## Environment variables

| Key | Purpose |
| --- | --- |
| `MONGODB_URI` | Railway **public** Mongo URL (`…proxy.rlwy.net:PORT/?authSource=admin`) |
| `MONGODB_DB` | Database name, e.g. `ukt-sample-tracker` |
| `SESSION_SECRET` | 32+ random characters for the session cookie |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `ADMIN_NAME` | The default administrator. The password is checked against the env value and never stored. |
| `NEXT_PUBLIC_FACTORY_TIMEZONE` | Factory time zone, default `Asia/Kolkata` |
| `CRON_SECRET` | Any random string. Vercel Cron sends it to `/api/cron/follow-ups`. |
| `MAIL_SECRET` | *(optional)* Encrypts the stored Gmail App Password. Defaults to `SESSION_SECRET`. |
| `APP_URL` | *(optional)* Public URL used for links in emails. On Vercel, the production URL is detected automatically. |

Copy `.env.example` to `.env.local` for local work. On Vercel, add the same keys under *Project → Settings → Environment Variables*.

**Files** (tech packs, costing sheets, chat images and voice notes) are stored in MongoDB GridFS, so no extra storage service is needed. They upload in 3 MB chunks, so files up to 25 MB work within Vercel's request-size limit.

## Running locally

```bash
npm install
npm run dev        # http://localhost:3000, sign in with ADMIN_USERNAME / ADMIN_PASSWORD
```

On a fresh database, sign in as the admin and click **Load demo data** to explore with fictional buyers and sample orders, including delays, remarks, conversions and chat. This also creates the demo sign-ins `demo.md` and `demo.merch1`–`demo.merch3`; their password is shown on the admin page. Every demo record is flagged and is removed by **Remove demo data**. Remove it before going live.

## Project structure

```
src/
  proxy.ts                       optimistic auth + role routing (cookie only)
  app/
    (auth)/login                 sign-in
    (app)/                       signed-in area (shell + branded loader)
      admin/  admin/email/       users & access, Gmail follow-ups
      sample-orders/  buyers/    sample orders (list, new, detail, edit), buyers
      status/  conversion/       stage updates, bulk conversion
      notifications/  chat/      notifications, team chat
      md/  md/tna/  monitor/  team/   MD overview, TNA sheet, monitor, users
    actions/                     Server Actions (each re-checks permissions)
    api/files                    chunked uploads + downloads (GridFS)
    api/chat/sync  api/pulse     chat polling, unread badges
    api/cron/follow-ups          daily follow-up job (Vercel Cron)
    api/health                   MongoDB connectivity check
  components/                    ui kit, charts, orders, files, chat, mail, md/tna, shell
  lib/
    domain.ts  roles.ts          vocabulary, stage library, permissions, navigation
    stages.ts                    stage planning engine (pure)
    models/                      Mongoose schemas
    server/                      data loaders, files, mail, follow-ups, analytics, demo data
    dal.ts  session.ts  jwt.ts   Data Access Layer and sessions
```

## Health check

`GET /api/health` reports whether the app can reach MongoDB.
