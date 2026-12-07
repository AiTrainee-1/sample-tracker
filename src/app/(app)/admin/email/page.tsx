import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AtSign, CalendarClock, CheckCircle2, CircleDashed, History, KeyRound, Lock, MailCheck, PlugZap, Server, ShieldAlert, XCircle } from "lucide-react";
import { MailSettingsForm } from "@/components/mail/mail-settings-form";
import { MailTools } from "@/components/mail/mail-tools";
import { FilterBar, FilterSelect, FilterTabs } from "@/components/ui/filters";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import type { Tone } from "@/lib/domain";
import { cn, formatDateTime, timeAgo } from "@/lib/format";
import { EmailLog, type EmailKind } from "@/lib/models/email-log";
import { User } from "@/lib/models/user";
import { getNow, loadActivity } from "@/lib/server/data";
import { getMailSettings } from "@/lib/server/mail";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Gmail Follow-ups" };

const KIND_META: Record<EmailKind, { label: string; tone: Tone }> = {
  follow_up: { label: "Daily follow-up", tone: "indigo" },
  md_query: { label: "MD question", tone: "rose" },
  test: { label: "Test", tone: "slate" },
};
const STATUS_META: Record<"sent" | "failed" | "skipped", { label: string; tone: Tone }> = {
  sent: { label: "Sent", tone: "emerald" },
  failed: { label: "Failed", tone: "rose" },
  skipped: { label: "Not sent", tone: "amber" },
};

const GUIDE: ReactNode[] = [
  <>
    Sign in to the Gmail account at <b>myaccount.google.com</b>.
  </>,
  <>
    Open <b>Security</b> and switch <b>2-Step Verification</b> on (App Passwords need it).
  </>,
  <>
    Search for <b>App passwords</b> (or open <b>myaccount.google.com/apppasswords</b>).
  </>,
  <>
    Create one named <b>Sample Tracker</b>.
  </>,
  <>
    Copy the 16-letter code, paste it into <b>App Password</b> and press <b>Save settings</b>. The Gmail login is checked straight away.
  </>,
  <>
    Press <b>Send test email</b> to see one arrive.
  </>,
];

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function MailPage({ searchParams }: { searchParams: SP }) {
  const me = await requirePermission("manageMail");
  const sp = await searchParams;
  const now = getNow();
  const kind = firstParam(sp.kind) ?? "all";
  const status = firstParam(sp.status) ?? "";

  await connectDB();
  const filter: Record<string, unknown> = {};
  if (kind in KIND_META) filter.kind = kind;
  if (status in STATUS_META) filter.status = status;
  const [settings, logs, counts, admin, history] = await Promise.all([
    getMailSettings(),
    EmailLog.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
    EmailLog.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$kind", n: { $sum: 1 } } }]),
    User.findById(me.id).select("email").lean(),
    loadActivity({ kind: "settings", action: { $in: ["mail", "mail_test"] } }, 25),
  ]);
  const countOf = (k: string) => counts.find((c) => c._id === k)?.n ?? 0;
  const configured = !!settings.gmailUser && settings.passwordReadable;
  const test = settings.lastTest;

  return (
    <div>
      <PageHeader
        eyebrow="Admin Portal"
        title="Gmail Follow-ups"
        subtitle="Daily reminders to merchandisers about pending and overdue stages, and the MD's questions about a stage, sent from your Gmail account."
        icon="Mail"
        tone="orange"
        actions={<MailTools canSend={configured} defaultTo={admin?.email || settings.gmailUser} />}
      />

      {/* What is stored right now (the password itself never leaves the server) */}
      <Card className="mb-6">
        <CardHeader
          title="Saved configuration"
          subtitle={
            settings.configUpdatedAt
              ? `Last changed ${formatDateTime(settings.configUpdatedAt)}${settings.configUpdatedBy ? ` by ${settings.configUpdatedBy}` : ""}`
              : "Nothing saved yet: fill in the settings below and press Save settings."
          }
          icon="ShieldCheck"
          tone={configured && test?.ok !== false ? "emerald" : "amber"}
        />
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-b-3xl border-t border-ink-100 bg-ink-100 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[1.4fr_1.2fr_1fr_1fr_1fr]">
          <ConfigItem icon={<AtSign />} label="Gmail address" state={settings.gmailUser ? "good" : "warn"}>
            {settings.gmailUser ? <span className="break-words">{settings.gmailUser}</span> : "Not saved"}
          </ConfigItem>
          <ConfigItem
            icon={settings.hasPassword && !settings.passwordReadable ? <ShieldAlert /> : <Lock />}
            label="App Password"
            state={!settings.hasPassword ? "warn" : settings.passwordReadable ? "good" : "bad"}
            note={
              !settings.hasPassword
                ? "Add it below"
                : !settings.passwordReadable
                  ? "Cannot be decrypted: the server key changed. Enter it again."
                  : `Encrypted (AES-256-GCM)${settings.passwordSetAt ? ` · set ${formatDateTime(settings.passwordSetAt)}` : ""}${settings.passwordSetBy ? ` by ${settings.passwordSetBy}` : ""}`
            }
          >
            {!settings.hasPassword ? "Not saved" : settings.passwordReadable ? <span className="font-mono whitespace-nowrap">•••• •••• •••• ••••</span> : "Saved but unreadable"}
          </ConfigItem>
          <ConfigItem
            icon={!test ? <CircleDashed /> : test.ok ? <PlugZap /> : <XCircle />}
            label="Gmail login"
            state={!test ? "neutral" : test.ok ? "good" : "bad"}
            note={!test ? (configured ? "Press Test connection" : "Checked after saving") : test.ok ? `Checked ${timeAgo(test.at, now)}` : test.error}
          >
            {!test ? "Not checked yet" : test.ok ? "Connected" : `Failed ${timeAgo(test.at, now)}`}
          </ConfigItem>
          <ConfigItem
            icon={<MailCheck />}
            label="Daily follow-up emails"
            state={settings.enabled && configured ? "good" : settings.enabled ? "warn" : "neutral"}
            note={`“Coming up” = due within ${settings.dueSoonDays} day${settings.dueSoonDays === 1 ? "" : "s"}${settings.ccMd ? " · MD in copy" : ""}`}
          >
            {settings.enabled ? (configured ? "On · 9:00 AM IST" : "On, but Gmail not ready") : "Off (in-app reminders only)"}
          </ConfigItem>
          <ConfigItem icon={<CalendarClock />} label="Last follow-up run" state="neutral" note={settings.lastRunSummary || "Runs every morning, or press Send follow-ups now"}>
            {settings.lastRunAt ? timeAgo(settings.lastRunAt, now) : "Not run yet"}
          </ConfigItem>
        </dl>
      </Card>

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader title="Email settings" subtitle="The App Password is encrypted and never shown again." icon="Settings2" tone="orange" />
          <div className="p-5">
            <MailSettingsForm settings={settings} />
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-ink-900">
              <KeyRound className="size-4 text-orange-500" /> Create a Gmail App Password
            </h2>
            <ol className="space-y-2.5 text-[13px] text-ink-700">
              {GUIDE.map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orange-50 font-mono text-[11px] font-bold text-orange-600 ring-1 ring-orange-200">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500">
              The normal Gmail password does not work here. If the Google password is changed, Google cancels App Passwords and a new one must be created.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-ink-900">
              <Server className="size-4 text-ink-500" /> Server set-up (one time)
            </h2>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="font-mono text-xs font-bold text-ink-800">CRON_SECRET</dt>
                <dd className="text-ink-600">
                  Any long random text, added in Vercel → Settings → Environment Variables. Vercel Cron then calls <span className="font-mono text-xs">/api/cron/follow-ups</span>{" "}
                  every day at 9:00 AM IST (set in vercel.json). Another host can call the same URL with the header{" "}
                  <span className="font-mono text-xs">Authorization: Bearer &lt;CRON_SECRET&gt;</span>.
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs font-bold text-ink-800">APP_URL</dt>
                <dd className="text-ink-600">
                  The site address used for the buttons inside emails. On Vercel the production URL is used automatically, so this is only needed for a custom domain.
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs font-bold text-ink-800">MAIL_SECRET (optional)</dt>
                <dd className="text-ink-600">Key that encrypts the App Password. Defaults to SESSION_SECRET; if either changes, save the App Password again.</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>

      {/* Settings history */}
      <Card className="mb-6">
        <CardHeader
          title="Settings history"
          subtitle="Every change to these settings and every Gmail login check, newest first. Passwords are never recorded."
          icon="History"
          tone="violet"
        />
        {history.length ? (
          <ol className="divide-y divide-ink-100 px-5 pb-3">
            {history.map((h) => {
              const failed = /failed/i.test(h.message);
              return (
                <li key={h.id} className="flex gap-3 py-3">
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4",
                      h.action === "mail_test" ? (failed ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600") : "bg-violet-50 text-violet-600",
                    )}
                    aria-hidden
                  >
                    {h.action === "mail_test" ? failed ? <XCircle /> : <CheckCircle2 /> : <History />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <ul className="space-y-0.5 text-[13px] text-ink-800">
                      {h.message.split(" · ").map((part, i) => (
                        <li key={i} className={cn(/failed/i.test(part) && "text-rose-700")}>
                          {part}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[11px] text-ink-400">
                      {h.actorName} · <span title={formatDateTime(h.createdAt)}>{timeAgo(h.createdAt, now)}</span> · {formatDateTime(h.createdAt)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState title="No changes yet" description="Saving the settings or testing the Gmail login is recorded here." />
        )}
      </Card>

      {/* Log */}
      <Card className="overflow-hidden">
        <CardHeader title="Email log" subtitle="The 50 most recent emails, including ones that could not be sent." icon="History" tone="slate" />
        <div className="px-5 pt-4">
          <FilterBar className="mb-3">
            <FilterTabs
              param="kind"
              options={[
                {
                  value: "all",
                  label: "All",
                  count: counts.reduce((n, c) => n + c.n, 0),
                },
                {
                  value: "follow_up",
                  label: "Daily follow-ups",
                  count: countOf("follow_up"),
                },
                {
                  value: "md_query",
                  label: "MD questions",
                  count: countOf("md_query"),
                },
                { value: "test", label: "Tests", count: countOf("test") },
              ]}
            />
            <FilterSelect
              param="status"
              label="Status"
              placeholder="Any status"
              options={Object.entries(STATUS_META).map(([value, m]) => ({
                value,
                label: m.label,
              }))}
            />
          </FilterBar>
        </div>
        {logs.length ? (
          <Table stack>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Type</Th>
                <Th>To</Th>
                <Th>Subject</Th>
                <Th>From</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={String(l._id)} className={trHover}>
                  <Td label="When" className="whitespace-nowrap">
                    <span title={formatDateTime(l.createdAt)} className="text-[13px] text-ink-700">
                      {timeAgo(l.createdAt, now)}
                    </span>
                  </Td>
                  <Td label="Type">
                    <Badge tone={KIND_META[l.kind].tone}>{KIND_META[l.kind].label}</Badge>
                  </Td>
                  <Td label="To" className="max-md:col-span-2">
                    <p className="font-medium text-ink-800">{l.toName || l.to || "—"}</p>
                    {l.to && l.toName && <p className="text-[11px] text-ink-400">{l.to}</p>}
                    {!!l.cc?.length && <p className="text-[11px] text-ink-400">+ {l.cc.length} in copy</p>}
                  </Td>
                  <Td label="Subject" className="max-w-[340px] max-md:col-span-2">
                    <p className="truncate text-ink-800 max-md:whitespace-normal" title={l.subject}>
                      {l.subject}
                    </p>
                    {l.body && (
                      <p className="truncate text-[11px] text-ink-400" title={l.body}>
                        {l.body}
                      </p>
                    )}
                  </Td>
                  <Td label="From" className="text-[13px]">
                    {l.byName || "—"}
                  </Td>
                  <Td label="Status">
                    <Badge tone={STATUS_META[l.status].tone} dot title={l.error ?? undefined}>
                      {STATUS_META[l.status].label}
                    </Badge>
                    {l.error && (
                      <p className="mt-1 max-w-[220px] truncate text-[11px] text-rose-600" title={l.error}>
                        {l.error}
                      </p>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="No emails yet" description="Daily follow-ups, MD questions and test emails appear here." />
        )}
      </Card>
    </div>
  );
}

function ConfigItem({ icon, label, state, note, children }: { icon: ReactNode; label: string; state: "good" | "warn" | "bad" | "neutral"; note?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-3 bg-white/90 p-4">
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-4.5",
          state === "good"
            ? "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200"
            : state === "bad"
              ? "bg-rose-50 text-rose-600 ring-1 ring-rose-200"
              : state === "warn"
                ? "bg-amber-50 text-amber-600 ring-1 ring-amber-200"
                : "bg-ink-100 text-ink-500",
        )}
        aria-hidden
      >
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{label}</dt>
        <dd className="mt-0.5 text-[14px] font-semibold text-ink-900">{children}</dd>
        {note && <dd className={cn("mt-0.5 text-[12px]", state === "bad" ? "text-rose-600" : "text-ink-500")}>{note}</dd>}
      </div>
    </div>
  );
}
