import "server-only";
// Gmail SMTP (App Password) for follow-up reminders and MD questions.
import { lookup } from "node:dns/promises";
import { createTransport } from "nodemailer";
import { connectDB } from "@/lib/db";
import { APP_NAME, COMPANY_NAME, DEFAULT_MAIL_SETTINGS } from "@/lib/domain";
import { EmailLog, type IEmailLog } from "@/lib/models/email-log";
import { Settings } from "@/lib/models/settings";
import { decryptSecret } from "@/lib/server/secret";

export type MailSettingsView = {
  enabled: boolean;
  gmailUser: string;
  /** An encrypted App Password is stored. The password itself never leaves the server. */
  hasPassword: boolean;
  /** False when the stored password cannot be decrypted (MAIL_SECRET / SESSION_SECRET changed). */
  passwordReadable: boolean;
  passwordSetAt: string | null;
  passwordSetBy: string;
  lastTest: { at: string; ok: boolean; error: string } | null;
  configUpdatedAt: string | null;
  configUpdatedBy: string;
  fromName: string;
  sendHour: number;
  dueSoonDays: number;
  ccMd: boolean;
  lastRunDate: string | null;
  lastRunAt: string | null;
  lastRunSummary: string;
};

export async function getMailSettings(): Promise<MailSettingsView> {
  await connectDB();
  const doc = await Settings.findById("global").lean();
  const m = doc?.mail;
  return {
    enabled: m?.enabled ?? DEFAULT_MAIL_SETTINGS.enabled,
    gmailUser: m?.gmailUser ?? "",
    hasPassword: !!m?.appPasswordEnc,
    passwordReadable: !!m?.appPasswordEnc && decryptSecret(m.appPasswordEnc) !== null,
    passwordSetAt: m?.appPasswordSetAt ? new Date(m.appPasswordSetAt).toISOString() : null,
    passwordSetBy: m?.appPasswordSetBy ?? "",
    lastTest: m?.lastTestAt
      ? {
          at: new Date(m.lastTestAt).toISOString(),
          ok: !!m.lastTestOk,
          error: m.lastTestError ?? "",
        }
      : null,
    configUpdatedAt: m?.configUpdatedAt ? new Date(m.configUpdatedAt).toISOString() : null,
    configUpdatedBy: m?.configUpdatedBy ?? "",
    fromName: m?.fromName ?? DEFAULT_MAIL_SETTINGS.fromName,
    sendHour: m?.sendHour ?? DEFAULT_MAIL_SETTINGS.sendHour,
    dueSoonDays: m?.dueSoonDays ?? DEFAULT_MAIL_SETTINGS.dueSoonDays,
    ccMd: m?.ccMd ?? DEFAULT_MAIL_SETTINGS.ccMd,
    lastRunDate: m?.lastRunDate ?? null,
    lastRunAt: m?.lastRunAt ? new Date(m.lastRunAt).toISOString() : null,
    lastRunSummary: m?.lastRunSummary ?? "",
  };
}

/** Public base URL for links inside emails. */
export function appUrl(): string {
  const explicit = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export const MAIL_NOT_SET_UP = "Gmail is not set up";
const MAIL_UNREADABLE = "The saved App Password cannot be decrypted (MAIL_SECRET or SESSION_SECRET changed). Enter it again and save.";
const SMTP_HOST = "smtp.gmail.com";

/**
 * nodemailer looks hosts up with its own DNS client, which asks the DNS servers directly and skips the
 * operating system's resolver. Where DNS goes through a local proxy, VPN or security software (Windows
 * reports 127.0.0.1) that client hangs until the connection times out, while the browser reaches Gmail
 * fine. So resolve with the OS resolver here and hand nodemailer the address; TLS still checks the
 * certificate against smtp.gmail.com (servername).
 */
async function smtpAddress(): Promise<string> {
  try {
    const all = await lookup(SMTP_HOST, { all: true });
    return (all.find((a) => a.family === 4) ?? all[0])?.address ?? SMTP_HOST;
  } catch {
    return SMTP_HOST; // let nodemailer try its own lookup
  }
}

async function transport() {
  await connectDB();
  const doc = await Settings.findById("global").select("mail").lean();
  const user = doc?.mail?.gmailUser;
  if (!user || !doc?.mail?.appPasswordEnc) return { reason: MAIL_NOT_SET_UP } as const;
  const pass = decryptSecret(doc.mail.appPasswordEnc)?.replace(/\s+/g, "");
  if (!pass) return { reason: MAIL_UNREADABLE } as const;
  return {
    from: {
      name: doc?.mail?.fromName || DEFAULT_MAIL_SETTINGS.fromName,
      address: user,
    },
    transporter: createTransport({
      host: await smtpAddress(),
      servername: SMTP_HOST,
      port: 465,
      secure: true,
      auth: { user, pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    }),
  };
}

/** Checks the Gmail login without sending anything. */
export async function verifyMail(): Promise<{ ok: boolean; error?: string }> {
  const t = await transport();
  if ("reason" in t)
    return {
      ok: false,
      error: t.reason === MAIL_NOT_SET_UP ? "Save the Gmail address and App Password first (press “Save settings”)." : t.reason,
    };
  try {
    await t.transporter.verify();
    return { ok: true };
  } catch (error) {
    console.error("[mail] Gmail check failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: friendlyError(error) };
  }
}

/** Remembers the result of the last Gmail login check (shown on the admin page). */
export async function recordMailTest(res: { ok: boolean; error?: string }) {
  await connectDB();
  await Settings.updateOne(
    { _id: "global" },
    {
      $set: {
        "mail.lastTestAt": new Date(),
        "mail.lastTestOk": res.ok,
        "mail.lastTestError": res.ok ? "" : (res.error ?? "").slice(0, 300),
      },
    },
    { upsert: true },
  );
}

function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (/535|Username and Password not accepted|BadCredentials/i.test(msg))
    return "Gmail rejected the login. Check the address and use a 16-character App Password (not the normal password).";
  if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo|DNS lookup|timed out/i.test(msg))
    return "Could not reach smtp.gmail.com (network or DNS problem). Check the internet connection and try again.";
  return msg.slice(0, 300);
}

export type SendInput = {
  to: string;
  toName?: string;
  cc?: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  log: Pick<IEmailLog, "kind"> & Partial<Pick<IEmailLog, "toUser" | "order" | "stageKey" | "by" | "byName" | "body" | "isDemo">>;
};

/** Sends one email through Gmail and records it in the email log. Never throws. */
export async function sendMail(input: SendInput): Promise<{ ok: boolean; error?: string; logId?: string }> {
  const record = async (status: "sent" | "failed" | "skipped", error?: string) => {
    try {
      const doc = await EmailLog.create({
        ...input.log,
        to: input.to,
        toName: input.toName,
        cc: input.cc ?? [],
        subject: input.subject.slice(0, 300),
        status,
        error: error?.slice(0, 500),
      });
      return String(doc._id);
    } catch (e) {
      console.error("[mail] could not log", e);
      return undefined;
    }
  };
  if (!input.to)
    return {
      ok: false,
      error: "No email address",
      logId: await record("skipped", "No email address"),
    };
  const t = await transport();
  if ("reason" in t)
    return {
      ok: false,
      error: t.reason,
      logId: await record("skipped", t.reason),
    };
  try {
    await t.transporter.sendMail({
      from: t.from,
      to: input.toName ? { name: input.toName, address: input.to } : input.to,
      cc: input.cc?.length ? input.cc : undefined,
      replyTo: input.replyTo,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    return { ok: true, logId: await record("sent") };
  } catch (error) {
    const msg = friendlyError(error);
    console.error("[mail] send failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: msg, logId: await record("failed", msg) };
  }
}

/* ------------------------------------------------------------- templates */

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Simple, email-client-safe layout (inline styles, one column). `body` is trusted HTML built with escapeHtml. */
export function emailLayout(opts: { title: string; preheader?: string; body: string; cta?: { label: string; href: string } }): string {
  const cta = opts.cta
    ? `<p style="margin:24px 0 8px"><a href="${escapeHtml(opts.cta.href)}" style="display:inline-block;background:#155eef;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:10px">${escapeHtml(opts.cta.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f4f7fc;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#101828">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(opts.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fc;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:16px;border:1px solid #e4eaf2">
<tr><td style="background:#0b1630;border-radius:16px 16px 0 0;padding:18px 24px;color:#ffffff;font-weight:700;font-size:15px">${escapeHtml(COMPANY_NAME)} · ${escapeHtml(APP_NAME)}</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(opts.title)}</h1>
${opts.body}
${cta}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eef2f8;color:#98a2b3;font-size:12px">Sent automatically by the ${escapeHtml(APP_NAME)}. Reply to this email to answer the sender.</td></tr>
</table></td></tr></table></body></html>`;
}
