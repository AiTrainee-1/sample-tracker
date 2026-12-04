# UK Textiles · Sample Tracker

Sample development, sample-room production and sample-to-bulk conversion tracking for a Tiruppur knitwear exporter.

**Stack:** Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind CSS v4 · MongoDB (Mongoose) on Railway · Recharts · Motion · deployed on Vercel.

## What it does

The app follows the Tiruppur sampling flow end to end: **buyer → style / enquiry → samples → stages → courier → buyer feedback → bulk PO**.

| Area | Highlights |
| --- | --- |
| **Samples & TNA** | Each sample type (proto, fit, size set, salesman, photo, PP, TOP, counter) is planned on working days from the admin-editable stage route. The default route is tech pack → pattern → yarn → knitting → dyeing / lab dip → compacting → cutting → printing / embroidery → stitching → checking → ironing / packing → courier dispatch → buyer feedback. Every stage records a planned and actual start and end, a status, and delay or overrun. Projected dispatch is rolled forward from what really happened. |
| **Sample locator** | A live board showing which department holds each open sample, plus a "With buyer" column. |
| **Work queues** | Each department role (pattern, fabric, cutting, embellishment, QC, finishing, dispatch) gets its own queue: overdue, in progress, ready, on hold and coming this week. Stages are started and completed in one click, with the date. |
| **Dispatch & feedback** | Dispatch records the courier and AWB. Feedback is approved, revision or rejected; revision plans the next round with the same route. |
| **45-day conversion** | Dispatching a sample marked *final* starts the bulk-conversion clock. Each style then shows one of: awaiting PO, not converted (45 days or more), converted on time, converted late, or lost. Rates are tracked per buyer. |
| **Sample room** | Tailors, a daily production log (attendance, hours, overtime, pieces per sample) and a performance view. Efficiency is earned SAM minutes ÷ available minutes. Coverage is output value ÷ day wage, with a verdict of profit, marginal or loss. Wages are allocated to samples as stitching labour cost. |
| **Costs** | Material, processing, trims, embellishment and courier costs per sample, plus allocated stitching labour and charges recovered from the buyer. |
| **MD portal** | Executive overview, pipeline and delays (department attribution, planned vs actual durations), production and costs, conversion analytics, and the buyer portfolio. |
| **Admin portal** | Users and roles, workflow stage editor, settings (conversion window, workday hours, ₹ per SAM minute, weekly off, feedback wait), activity log, and demo data load / remove. |

### Roles

| Role | Home | Can |
| --- | --- | --- |
| Administrator (from `.env`) | `/admin` | Everything; manages users, workflow and settings |
| Managing Director | `/md` | Read-only executive dashboards and drill-downs |
| Merchandiser | `/merchandising` | Buyers, styles, sample planning, dispatch, feedback, bulk POs |
| Sample Room In-charge | `/sample-room` | Tailors, daily production, stitching stage |
| Pattern Master, Fabric Coordinator, Cutting Master, Print & Embroidery, QC Inspector, Finishing Supervisor, Dispatch Coordinator | `/my-work` | Start / complete / hold their own department's stages |

## Environment variables

| Key | Purpose |
| --- | --- |
| `MONGODB_URI` | Railway **public** Mongo URL (`…proxy.rlwy.net:PORT/?authSource=admin`) |
| `MONGODB_DB` | Database name, e.g. `ukt-sample-tracker` |
| `SESSION_SECRET` | 32+ random characters for the session cookie |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `ADMIN_NAME` | The default administrator. The password is checked against the env value and never stored. |
| `NEXT_PUBLIC_FACTORY_TIMEZONE` | Factory time zone, default `Asia/Kolkata` |

Copy `.env.example` to `.env.local` for local work. On Vercel, add the same keys under *Project → Settings → Environment Variables*.

## Running locally

```bash
npm install
npm run dev        # http://localhost:3000, sign in with ADMIN_USERNAME / ADMIN_PASSWORD
```

On a fresh database, sign in as the admin and go to **Control Center → Load demo data** to explore with realistic fictional buyers, samples, tailors and production logs. It also creates one demo sign-in per role (`demo.md`, `demo.merch1`, `demo.sampleroom`, `demo.qc`, …); their shared password is shown on the Control Center while demo data exists. Every demo record is flagged and removed with **Remove demo data**. Remove it before going live.

Sample-room output is valued with each sample's **SAM**, the standard minutes for one tailor to make one complete sample piece. New samples default to the garment type's value in `src/lib/domain.ts` (for example, T-shirt 45, hoodie 100). These are about 3–4 times a bulk-line SAM, because sample pieces are made one at a time with machine changes. Edit the SAM on a sample if your room's times differ.

## Project structure

```
src/
  proxy.ts                     optimistic auth + role routing (cookie only)
  app/
    (auth)/login               sign-in
    (app)/                     signed-in area (shell + branded loader)
      admin/ md/ merchandising/ sample-room/ my-work/
      buyers/ orders/ samples/ tracker/ conversion/ account/
    actions/                   Server Actions (each re-checks permissions)
    api/health                 MongoDB connectivity check
  components/
    brand/                     UKT monogram, wordmark, animated loader
    ui/                        design system (cards, tiles, forms, dialogs, filters, motion)
    charts/                    Recharts kit + validated colour palette
    samples/ orders/ forms/ shell/ md/ sample-room/ admin/
  lib/
    domain.ts roles.ts         vocabulary, stage route defaults, permissions, navigation
    tna.ts planning.ts         stage health, projections, planning, conversion buckets (pure)
    production.ts              SAM efficiency, wage coverage, labour allocation (pure)
    models/                    Mongoose schemas
    server/                    data loaders, auth, settings, analytics, demo data
    dal.ts session.ts jwt.ts   Data Access Layer and sessions
```

## Health check

`GET /api/health` reports whether the app can reach MongoDB.
