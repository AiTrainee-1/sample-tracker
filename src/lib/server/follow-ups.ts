import "server-only";
// Daily follow-up: in-app reminders for every merchandiser, plus a personalised
// Gmail digest of their pending sample activities when email is switched on.
// Runs from the Vercel cron (/api/cron/follow-ups) or "Send follow-ups now".
import { connectDB } from "@/lib/db";
import { CONFIRMATION_STAGE, STALE_ORDER_DAYS } from "@/lib/domain";
import { formatDate, todayISO } from "@/lib/format";
import { Settings } from "@/lib/models/settings";
import { User } from "@/lib/models/user";
import type { CurrentUser } from "@/lib/dal";
import { logActivity } from "@/lib/server/core";
import { deleteOrphanFiles } from "@/lib/server/files";
import { appUrl, emailLayout, escapeHtml, getMailSettings, sendMail } from "@/lib/server/mail";
import { notify } from "@/lib/server/notify";
import { loadOrders, OPEN_ORDER_FILTER } from "@/lib/server/orders";
import type { OrderView, StageView } from "@/lib/types";

export type FollowUpResult = {
  ran: boolean;
  date: string;
  /** One line for the admin page and the activity log. */
  summary: string;
  merchandisers: number;
  emailsSent: number;
  emailsFailed: number;
  notifications: number;
  overdue: number;
  dueToday: number;
  dueSoon: number;
  conversions: number;
  stale: number;
  error?: string;
};

type StageItem = { order: OrderView; stage: StageView };
type Bucket = {
  overdue: StageItem[];
  dueToday: StageItem[];
  dueSoon: StageItem[];
  conversions: OrderView[];
  stale: OrderView[];
};

const DAY = 86_400_000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function collect(orders: OrderView[], dueSoonDays: number, now: number): Map<string, Bucket> {
  const out = new Map<string, Bucket>();
  for (const o of orders) {
    if (!o.merchandiser) continue;
    const b = out.get(o.merchandiser.id) ?? { overdue: [], dueToday: [], dueSoon: [], conversions: [], stale: [] };
    for (const s of o.stages) {
      if (!s.isLeaf || s.status === "done" || s.key === CONFIRMATION_STAGE) continue;
      if (s.health === "overdue") b.overdue.push({ order: o, stage: s });
      else if (s.health === "due_today") b.dueToday.push({ order: o, stage: s });
      else if (s.dueInDays > 0 && s.dueInDays <= dueSoonDays) b.dueSoon.push({ order: o, stage: s });
    }
    const c = o.conversion;
    if ((c.status === "awaiting" || c.status === "responded") && c.daysLeft !== null && c.daysLeft <= 7) b.conversions.push(o);
    if (now - Date.parse(o.lastActivityAt) >= STALE_ORDER_DAYS * DAY) b.stale.push(o);
    out.set(o.merchandiser.id, b);
  }
  for (const b of out.values()) {
    b.overdue.sort((x, y) => x.stage.dueInDays - y.stage.dueInDays);
    b.dueSoon.sort((x, y) => x.stage.dueInDays - y.stage.dueInDays);
    b.conversions.sort((x, y) => (x.conversion.daysLeft ?? 0) - (y.conversion.daysLeft ?? 0));
  }
  return out;
}

const isEmpty = (b: Bucket) => !b.overdue.length && !b.dueToday.length && !b.dueSoon.length && !b.conversions.length && !b.stale.length;

/* ------------------------------------------------------------------ email */

const th = (label: string) => `<th align="left" style="padding:7px 8px;border-bottom:1px solid #e4eaf2;background:#f8fafc;color:#667085;font-size:11px;text-transform:uppercase;letter-spacing:.04em">${escapeHtml(label)}</th>`;
const td = (value: string, extra = "") => `<td style="padding:7px 8px;border-bottom:1px solid #eef2f8;font-size:13px;vertical-align:top;${extra}">${value}</td>`;

function stageTable(items: StageItem[], tone: string, when: (s: StageView) => string): string {
  const rows = items
    .map(({ order: o, stage: s }) => {
      const remark = s.lastRemark ? escapeHtml(s.lastRemark.text.slice(0, 140)) : "<span style=\"color:#98a2b3\">—</span>";
      return `<tr>${td(`<a href="${escapeHtml(`${appUrl()}/status?o=${o.id}`)}" style="color:#155eef;text-decoration:none;font-weight:600">${escapeHtml(o.code)}</a><br><span style="color:#667085">${escapeHtml(o.name)}</span>`)}${td(escapeHtml(o.buyer.name))}${td(escapeHtml(s.name))}${td(escapeHtml(formatDate(s.plannedEnd)), "white-space:nowrap")}${td(`<b style="color:${tone}">${escapeHtml(when(s))}</b>`, "white-space:nowrap")}${td(remark)}</tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:6px 0 18px"><tr>${th("Sample order")}${th("Buyer")}${th("Stage")}${th("Deadline")}${th("")}${th("Last remark")}</tr>${rows}</table>`;
}

function section(title: string, count: number, color: string, table: string) {
  return `<h2 style="margin:18px 0 4px;font-size:15px;color:${color}">${escapeHtml(title)} <span style="color:#98a2b3;font-weight:500">(${count})</span></h2>${table}`;
}

function digest(name: string, b: Bucket, date: string, now: number) {
  const first = name.split(/\s+/)[0] ?? name;
  const parts: string[] = [];
  const lines: string[] = [];
  if (b.overdue.length) {
    parts.push(section("Overdue stages: record the delay or mark them done", b.overdue.length, "#b42318", stageTable(b.overdue, "#b42318", (s) => `${-s.dueInDays}d overdue`)));
    lines.push(`OVERDUE (${b.overdue.length})`, ...b.overdue.map(({ order: o, stage: s }) => `- ${o.code} ${o.name} · ${s.name} · due ${formatDate(s.plannedEnd)} (${-s.dueInDays}d overdue)`));
  }
  if (b.dueToday.length) {
    parts.push(section("Due today", b.dueToday.length, "#b54708", stageTable(b.dueToday, "#b54708", () => "today")));
    lines.push(`DUE TODAY (${b.dueToday.length})`, ...b.dueToday.map(({ order: o, stage: s }) => `- ${o.code} ${o.name} · ${s.name}`));
  }
  if (b.dueSoon.length) {
    parts.push(section("Coming up", b.dueSoon.length, "#155eef", stageTable(b.dueSoon, "#155eef", (s) => `in ${s.dueInDays}d`)));
    lines.push(`COMING UP (${b.dueSoon.length})`, ...b.dueSoon.map(({ order: o, stage: s }) => `- ${o.code} ${o.name} · ${s.name} · due ${formatDate(s.plannedEnd)}`));
  }
  if (b.conversions.length) {
    const rows = b.conversions
      .map((o) => {
        const left = o.conversion.daysLeft ?? 0;
        return `<tr>${td(`<b>${escapeHtml(o.code)}</b><br><span style="color:#667085">${escapeHtml(o.name)}</span>`)}${td(escapeHtml(o.buyer.name))}${td(escapeHtml(o.conversion.dueAt ? formatDate(o.conversion.dueAt) : "—"), "white-space:nowrap")}${td(`<b style="color:${left < 0 ? "#b42318" : "#b54708"}">${left < 0 ? `${-left}d overdue` : `${left}d left`}</b>`, "white-space:nowrap")}</tr>`;
      })
      .join("");
    parts.push(
      section(
        "Buyer response for bulk order",
        b.conversions.length,
        "#027a48",
        `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:6px 0 18px"><tr>${th("Sample order")}${th("Buyer")}${th("Response due")}${th("")}</tr>${rows}</table>`,
      ),
    );
    lines.push(`BUYER RESPONSE (${b.conversions.length})`, ...b.conversions.map((o) => `- ${o.code} ${o.name} · due ${o.conversion.dueAt ? formatDate(o.conversion.dueAt) : "—"}`));
  }
  if (b.stale.length) {
    const rows = b.stale
      .map((o) => `<tr>${td(`<b>${escapeHtml(o.code)}</b> · ${escapeHtml(o.name)}`)}${td(escapeHtml(o.location))}${td(`${Math.floor((now - Date.parse(o.lastActivityAt)) / DAY)} days`, "white-space:nowrap")}</tr>`)
      .join("");
    parts.push(
      section(
        `No update for ${STALE_ORDER_DAYS}+ days`,
        b.stale.length,
        "#475467",
        `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:6px 0 18px"><tr>${th("Sample order")}${th("Currently at")}${th("Since last update")}</tr>${rows}</table>`,
      ),
    );
    lines.push(`NO RECENT UPDATE (${b.stale.length})`, ...b.stale.map((o) => `- ${o.code} ${o.name} · ${o.location}`));
  }

  const counts = [
    b.overdue.length && `${b.overdue.length} overdue`,
    b.dueToday.length && `${b.dueToday.length} due today`,
    b.dueSoon.length && `${b.dueSoon.length} coming up`,
  ]
    .filter(Boolean)
    .join(", ");
  const subject = `Sample follow-up for ${formatDate(date)}${counts ? `: ${counts}` : ""}`;
  const intro = `<p style="margin:0 0 10px;font-size:14px;line-height:1.6">Hi ${escapeHtml(first)},</p>
<p style="margin:0 0 6px;font-size:14px;line-height:1.6">Here are your pending sample activities for ${escapeHtml(formatDate(date))}. Please follow up with the teams and update each stage in the tracker: <b>Done</b> to forward it, <b>Delay</b> with the reason and extra days when it is overdue, or a <b>Remark</b> with the latest status.</p>`;
  const html = emailLayout({ title: "Your pending sample activities", preheader: counts || "Your daily sample follow-up", body: intro + parts.join(""), cta: { label: "Update Sample Order Status", href: `${appUrl()}/status` } });
  const text = `Hi ${first},\n\nHere are your pending sample activities for ${formatDate(date)}. Please follow up and update each stage in the tracker.\n\n${lines.join("\n")}\n\nUpdate: ${appUrl()}/status`;
  return { subject, html, text };
}

/* -------------------------------------------------------------------- run */

/**
 * The daily follow-up. Without `force` it claims today's run atomically, so the
 * cron (and any retries) send at most one batch a day. Never throws.
 */
export async function runFollowUps(opts: { force?: boolean; actor?: Pick<CurrentUser, "id" | "name" | "role"> | null } = {}): Promise<FollowUpResult> {
  const today = todayISO();
  const now = Date.now();
  const result: FollowUpResult = { ran: false, date: today, summary: "", merchandisers: 0, emailsSent: 0, emailsFailed: 0, notifications: 0, overdue: 0, dueToday: 0, dueSoon: 0, conversions: 0, stale: 0 };

  try {
    await connectDB();
    if (!opts.force) {
      try {
        await Settings.findOneAndUpdate({ _id: "global", "mail.lastRunDate": { $ne: today } }, { $set: { "mail.lastRunDate": today } }, { upsert: true });
      } catch (error) {
        if ((error as { code?: number }).code === 11000) return { ...result, summary: `Already ran today (${formatDate(today)})` };
        throw error;
      }
    }

    const [settings, orders, merchants, mds] = await Promise.all([
      getMailSettings(),
      loadOrders(OPEN_ORDER_FILTER),
      User.find({ role: "merchandiser" }).select("name email active isDemo").lean(),
      User.find({ role: "md", active: true, email: { $nin: [null, ""] } }).select("email").lean(),
    ]);
    const buckets = collect(orders, settings.dueSoonDays, now);
    const cc = settings.ccMd ? mds.map((m) => m.email!).filter(Boolean) : [];

    for (const merch of merchants) {
      const b = buckets.get(String(merch._id));
      if (!b || isEmpty(b) || !merch.active) continue;
      const id = String(merch._id);
      result.merchandisers++;
      result.overdue += b.overdue.length;
      result.dueToday += b.dueToday.length;
      result.dueSoon += b.dueSoon.length;
      result.conversions += b.conversions.length;
      result.stale += b.stale.length;

      // In-app reminders (deduplicated, so re-runs never repeat them).
      for (const { order: o, stage: s } of b.overdue)
        result.notifications += await notify([id], {
          kind: "stage_overdue",
          title: `${o.code} · ${s.name} is overdue`,
          body: `Deadline was ${formatDate(s.plannedEnd)} (${plural(-s.dueInDays, "day")} ago). Record a delay with the reason and extra days, or mark it done.`,
          href: `/status?o=${o.id}`,
          order: o.id,
          stageKey: s.key,
          dedupeKey: `overdue:${o.id}:${s.key}:${s.plannedEnd}`,
          isDemo: o.isDemo,
        });
      for (const { order: o, stage: s } of b.dueToday)
        result.notifications += await notify([id], {
          kind: "stage_due",
          title: `${o.code} · ${s.name} is due today`,
          body: `${o.name} (${o.buyer.name}). Mark it done and forward it to the next stage once it is complete.`,
          href: `/status?o=${o.id}`,
          order: o.id,
          stageKey: s.key,
          dedupeKey: `due:${o.id}:${s.key}:${s.plannedEnd}`,
          isDemo: o.isDemo,
        });
      for (const o of b.conversions) {
        const left = o.conversion.daysLeft ?? 0;
        result.notifications += await notify([id], {
          kind: "conversion_due",
          title: `${o.code} · buyer response ${left < 0 ? `overdue by ${plural(-left, "day")}` : left === 0 ? "due today" : `due in ${plural(left, "day")}`}`,
          body: `${o.name} (${o.buyer.name}) is waiting for the buyer's bulk-order decision. Record the response, conversion or rejection.`,
          href: "/conversion",
          order: o.id,
          dedupeKey: `conv:${o.id}:${o.conversion.dueAt ?? ""}`,
          isDemo: o.isDemo,
        });
      }
      const headline = [
        b.overdue.length && `${b.overdue.length} overdue`,
        b.dueToday.length && `${b.dueToday.length} due today`,
        b.dueSoon.length && `${b.dueSoon.length} coming up`,
        b.conversions.length && `${plural(b.conversions.length, "buyer response")} due`,
        b.stale.length && `${b.stale.length} without recent update`,
      ]
        .filter(Boolean)
        .join(", ");
      result.notifications += await notify([id], {
        kind: "follow_up",
        title: `Daily follow-up: ${headline}`,
        body: "Open Sample Order Status to update each stage.",
        href: "/status",
        dedupeKey: `followup:${today}`,
        isDemo: !!merch.isDemo,
      });

      // Personalised Gmail digest.
      if (settings.enabled && merch.email) {
        const mail = digest(merch.name, b, today, now);
        const res = await sendMail({
          to: merch.email,
          toName: merch.name,
          cc,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          log: { kind: "follow_up", toUser: merch._id, byName: opts.actor?.name ?? "Daily schedule", body: headline, isDemo: !!merch.isDemo },
        });
        if (res.ok) result.emailsSent++;
        else result.emailsFailed++;
      }
    }

    result.ran = true;
    const gmailReady = !!settings.gmailUser && settings.passwordReadable;
    const emailPart = !gmailReady
      ? "No emails: Gmail is not set up yet (in-app reminders only)"
      : settings.enabled
        ? `${plural(result.emailsSent, "email")} sent${result.emailsFailed ? `, ${result.emailsFailed} failed` : ""}`
        : "No emails: daily follow-up emails are switched off (in-app reminders only)";
    result.summary = result.merchandisers
      ? `${plural(result.merchandisers, "merchandiser")} reminded: ${result.overdue} overdue, ${result.dueToday} due today, ${result.dueSoon} coming up, ${result.conversions} buyer responses due. ${emailPart}.`
      : `Nothing to remind anyone about: no stage is overdue, due today or due in the next ${plural(settings.dueSoonDays, "day")}.${gmailReady ? "" : " (Gmail is not set up yet.)"}`;

    await Settings.updateOne(
      { _id: "global" },
      { $set: { "mail.lastRunAt": new Date(), "mail.lastRunSummary": result.summary, "mail.lastRunDate": today } },
      { upsert: true },
    );
    await logActivity(opts.actor ?? null, { kind: "email", action: "follow_up", message: `Daily follow-up${opts.force ? " (sent manually)" : ""}: ${result.summary}` });
  } catch (error) {
    console.error("[follow-ups] failed", error);
    result.error = "The follow-up run failed. Check the server logs and try again.";
    result.summary = result.error;
    // Nothing went out: release today's claim so the next cron call can retry.
    if (!opts.force && !result.emailsSent)
      await Settings.updateOne({ _id: "global", "mail.lastRunDate": today }, { $unset: { "mail.lastRunDate": 1 } }).catch(() => undefined);
  }

  try {
    await deleteOrphanFiles();
  } catch (error) {
    console.error("[follow-ups] orphan cleanup failed", error);
  }
  return result;
}
