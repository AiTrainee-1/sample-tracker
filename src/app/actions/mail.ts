"use server";

import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { DEFAULT_MAIL_SETTINGS, STAGE_HEALTH_META } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { Settings } from "@/lib/models/settings";
import { User } from "@/lib/models/user";
import { logActivity, touch } from "@/lib/server/core";
import { runFollowUps } from "@/lib/server/follow-ups";
import { appUrl, emailLayout, escapeHtml, getMailSettings, recordMailTest, sendMail, verifyMail } from "@/lib/server/mail";
import { notify } from "@/lib/server/notify";
import { loadOrder } from "@/lib/server/orders";
import { encryptSecret } from "@/lib/server/secret";
import { blankToUndefined, checkbox, fieldErrors, formValues, isObjectId, requiredNumber, requiredText, type FormState } from "@/lib/validations";

/* ------------------------------------------------------------- settings */

const settingsSchema = z
  .object({
    gmailUser: z.preprocess(blankToUndefined, z.email({ error: "Enter the Gmail address that sends the emails" }).optional()),
    appPassword: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\s+/g, "") : v),
      z.union([z.literal(""), z.string().regex(/^[a-zA-Z]{16}$/, "An App Password is 16 letters (spaces are fine)")]).optional(),
    ),
    fromName: requiredText("Sender name", 80, 2),
    enabled: checkbox,
    dueSoonDays: requiredNumber("Coming-up window", {
      min: 1,
      max: 7,
      int: true,
    }),
    ccMd: checkbox,
  })
  .refine((d) => !d.enabled || !!d.gmailUser, {
    path: ["gmailUser"],
    error: "Add the Gmail address before switching follow-ups on",
  });

export async function saveMailSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageMail");
  const parsed = settingsSchema.safeParse({
    gmailUser: formData.get("gmailUser"),
    appPassword: formData.get("appPassword") ?? "",
    fromName: formData.get("fromName"),
    enabled: formData.get("enabled"),
    dueSoonDays: formData.get("dueSoonDays"),
    ccMd: formData.get("ccMd"),
  });
  const values = formValues(formData);
  delete values.appPassword; // never echo a password back into the form (the browser keeps what was typed)
  const notSaved = "Not saved: fix the highlighted field and press Save again.";
  if (!parsed.success) return { message: notSaved, errors: fieldErrors(parsed.error), values };

  await connectDB();
  const cur = (await Settings.findById("global").select("mail").lean())?.mail;
  const password = parsed.data.appPassword || "";
  if (parsed.data.enabled && !password && !cur?.appPasswordEnc) {
    return {
      message: notSaved,
      errors: {
        appPassword: ["Add the App Password before switching follow-ups on"],
      },
      values,
    };
  }

  // What changed, in words, for the settings history (never the password itself).
  const d = parsed.data;
  const gmailUser = (d.gmailUser ?? "").toLowerCase();
  const before = {
    gmailUser: cur?.gmailUser ?? "",
    fromName: cur?.fromName ?? DEFAULT_MAIL_SETTINGS.fromName,
    enabled: cur?.enabled ?? DEFAULT_MAIL_SETTINGS.enabled,
    dueSoonDays: cur?.dueSoonDays ?? DEFAULT_MAIL_SETTINGS.dueSoonDays,
    ccMd: cur?.ccMd ?? DEFAULT_MAIL_SETTINGS.ccMd,
  };
  const changes: string[] = [];
  if (before.gmailUser !== gmailUser)
    changes.push(
      !gmailUser
        ? `Gmail address ${before.gmailUser} removed`
        : before.gmailUser
          ? `Gmail address changed from ${before.gmailUser} to ${gmailUser}`
          : `Gmail address set to ${gmailUser}`,
    );
  if (password) changes.push(cur?.appPasswordEnc ? "App Password replaced (stored encrypted)" : "App Password saved (stored encrypted)");
  if (before.fromName !== d.fromName) changes.push(`Sender name set to “${d.fromName}”`);
  if (before.enabled !== d.enabled) changes.push(d.enabled ? "Daily follow-up emails switched on" : "Daily follow-up emails switched off");
  if (before.dueSoonDays !== d.dueSoonDays) changes.push(`“Coming up” window changed from ${before.dueSoonDays} to ${d.dueSoonDays} days`);
  if (before.ccMd !== d.ccMd) changes.push(d.ccMd ? "MD copied on follow-up emails" : "MD no longer copied on follow-up emails");
  if (!changes.length)
    return {
      ok: true,
      message: "Nothing changed: the saved settings are already the same.",
    };

  const now = new Date();
  const set: Record<string, unknown> = {
    "mail.gmailUser": gmailUser,
    "mail.fromName": d.fromName,
    "mail.enabled": d.enabled,
    "mail.dueSoonDays": d.dueSoonDays,
    "mail.ccMd": d.ccMd,
    "mail.configUpdatedAt": now,
    "mail.configUpdatedBy": user.name,
  };
  const loginChanged = !!password || before.gmailUser !== gmailUser;
  if (password) {
    set["mail.appPasswordEnc"] = encryptSecret(password);
    set["mail.appPasswordSetAt"] = now;
    set["mail.appPasswordSetBy"] = user.name;
  }
  const update: Record<string, unknown> = { $set: set };
  if (loginChanged)
    update.$unset = {
      "mail.lastTestAt": 1,
      "mail.lastTestOk": 1,
      "mail.lastTestError": 1,
    };
  await Settings.updateOne({ _id: "global" }, update, { upsert: true });

  // A new address or password is checked against Gmail straight away.
  let test: { ok: boolean; error?: string } | null = null;
  if (loginChanged && gmailUser && (password || cur?.appPasswordEnc)) {
    test = await verifyMail();
    await recordMailTest(test);
    changes.push(test.ok ? "Gmail login checked: connected" : `Gmail login checked: failed (${test.error})`);
  }

  await logActivity(user, {
    kind: "settings",
    action: "mail",
    message: changes.join(" · "),
  });
  touch();
  if (test && !test.ok) return { message: `Saved, but the Gmail login check failed: ${test.error}` };
  return {
    ok: true,
    message: test?.ok ? "Saved and connected to Gmail. Emails can be sent." : "Email settings saved",
  };
}

export async function testMailConnection(): Promise<FormState> {
  const user = await requirePermission("manageMail");
  const res = await verifyMail();
  if ((await getMailSettings()).hasPassword) {
    await recordMailTest(res);
    await logActivity(user, {
      kind: "settings",
      action: "mail_test",
      message: res.ok ? "Connection test: connected to Gmail" : `Connection test failed: ${res.error}`,
    });
    touch();
  }
  return res.ok ? { ok: true, message: "Connected to Gmail. Emails can be sent." } : { message: res.error ?? "Could not connect to Gmail" };
}

const testSchema = z.object({
  to: z.email({ error: "Enter a valid email address" }),
});

export async function sendTestEmail(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageMail");
  const parsed = testSchema.safeParse({
    to: String(formData.get("to") ?? "").trim(),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  const html = emailLayout({
    title: "Test email from the Sample Tracker",
    preheader: "Gmail is connected",
    body: `<p style="margin:0 0 12px;font-size:14px;line-height:1.6">Hi,</p><p style="margin:0 0 12px;font-size:14px;line-height:1.6">This is a test sent by ${escapeHtml(user.name)}. If you can read it, daily follow-ups and MD questions will reach merchandisers.</p>`,
    cta: { label: "Open the Sample Tracker", href: appUrl() },
  });
  const res = await sendMail({
    to: parsed.data.to,
    subject: "Sample Tracker · test email",
    html,
    text: `This is a test sent by ${user.name}. If you can read it, daily follow-ups and MD questions will reach merchandisers.`,
    log: { kind: "test", by: new Types.ObjectId(user.id), byName: user.name },
  });
  if (res.ok) await recordMailTest({ ok: true });
  touch();
  return res.ok ? { ok: true, message: `Test email sent to ${parsed.data.to}` } : { message: res.error ?? "The test email could not be sent" };
}

export async function runFollowUpsNow(): Promise<FormState> {
  const user = await requirePermission("manageMail");
  const res = await runFollowUps({ force: true, actor: user });
  touch();
  if (res.error) return { message: res.error };
  return { ok: true, message: res.summary };
}

/* ------------------------------------------------------ MD asks a question */

const askSchema = z.object({
  orderId: z.string().refine(isObjectId, "Sample order not found"),
  stageKey: z.string().max(80).optional(),
  subject: requiredText("Subject", 200, 3),
  message: requiredText("Message", 4000, 3),
});

export type AskResult = { ok: boolean; message: string; emailed: boolean };

/** Whether questions can go out by email (Gmail address + App Password saved by the admin). */
export async function mailReady(): Promise<boolean> {
  await requirePermission("queryMerchandiser");
  const s = await getMailSettings();
  return !!s.gmailUser && s.passwordReadable;
}

/** MD / admin emails the responsible merchandiser about one sample order (optionally one stage). */
export async function askMerchandiser(input: { orderId: string; stageKey?: string; subject: string; message: string }): Promise<AskResult> {
  const user = await requirePermission("queryMerchandiser");
  const parsed = askSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      emailed: false,
      message: parsed.error.issues[0]?.message ?? "Check the message",
    };
  const { orderId, stageKey, subject, message } = parsed.data;

  const order = await loadOrder(orderId);
  if (!order) return { ok: false, emailed: false, message: "Sample order not found" };
  const stage = stageKey ? order.stages.find((s) => s.key === stageKey) : undefined;
  if (stageKey && !stage)
    return {
      ok: false,
      emailed: false,
      message: "Stage not found on this sample order",
    };
  if (!order.merchandiser)
    return {
      ok: false,
      emailed: false,
      message: "This sample order has no merchandiser assigned",
    };

  await connectDB();
  const [merch, asker] = await Promise.all([User.findById(order.merchandiser.id).select("name email active").lean(), User.findById(user.id).select("email").lean()]);
  if (!merch)
    return {
      ok: false,
      emailed: false,
      message: "The merchandiser's account no longer exists",
    };

  const firstName = merch.name.split(/\s+/)[0] ?? merch.name;
  const link = `${appUrl()}/status?o=${order.id}`;
  const about = stage ? `${order.code} · ${stage.name}` : order.code;

  // Context rows shown under the question.
  const rows: Array<[string, string]> = [
    ["Sample order", `${order.code} · ${order.name}`],
    ["Buyer", order.buyer.name],
  ];
  if (order.ioNumber) rows.push(["IO number", order.ioNumber]);
  if (stage) {
    rows.push(["Stage", `${stage.number}. ${stage.name}`]);
    rows.push(["Planned", `${formatDate(stage.plannedStart)} → ${formatDate(stage.plannedEnd)}`]);
    rows.push(["Actual", `${stage.actualStart ? formatDate(stage.actualStart) : "not started"} → ${stage.actualEnd ? formatDate(stage.actualEnd) : "not finished"}`]);
    rows.push(["Status", STAGE_HEALTH_META[stage.health].label]);
    if (stage.delays.length) rows.push(["Recorded delays", stage.delays.map((d) => `+${d.days}d: ${d.reason}`).join("\n")]);
    if (stage.lastRemark) rows.push(["Last remark", `${stage.lastRemark.text} (${stage.lastRemark.byName})`]);
  } else {
    rows.push(["Currently at", order.location]);
    rows.push(["Progress", `${order.doneCount}/${order.totalCount} stages done`]);
    if (order.overdueCount) rows.push(["Overdue stages", String(order.overdueCount)]);
    if (order.delayCount) rows.push(["Recorded delays", `${order.delayCount} (${order.delayDays} days)`]);
  }

  const table = `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-top:16px;font-size:13px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:7px 10px;border:1px solid #eef2f8;background:#f8fafc;color:#667085;width:140px;vertical-align:top">${escapeHtml(k)}</td><td style="padding:7px 10px;border:1px solid #eef2f8;color:#101828;white-space:pre-line">${escapeHtml(v)}</td></tr>`,
    )
    .join("")}</table>`;
  const html = emailLayout({
    title: `Question about ${about}`,
    preheader: message.slice(0, 120),
    body: `<p style="margin:0 0 12px;font-size:14px;line-height:1.6">Hi ${escapeHtml(firstName)},</p>
<p style="margin:0 0 4px;font-size:13px;color:#667085">${escapeHtml(user.name)} asks:</p>
<div style="margin:0 0 8px;padding:12px 14px;border-left:3px solid #155eef;background:#f5f9ff;font-size:14px;line-height:1.6;white-space:pre-line">${escapeHtml(message)}</div>
${table}`,
    cta: { label: "Open in Sample Order Status", href: link },
  });
  const text = `Hi ${firstName},\n\n${user.name} asks:\n${message}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nOpen: ${link}`;

  const oid = new Types.ObjectId(order.id);
  const mail = await sendMail({
    // A missing address is still logged, so the question shows on the stage and the TNA sheet.
    to: merch.active && merch.email ? merch.email : "",
    toName: merch.name,
    replyTo: asker?.email || undefined,
    subject,
    html,
    text,
    log: {
      kind: "md_query",
      order: oid,
      stageKey,
      toUser: merch._id,
      by: new Types.ObjectId(user.id),
      byName: user.name,
      body: message,
      isDemo: order.isDemo,
    },
  });

  await notify([String(merch._id)], {
    kind: "md_query",
    title: `${user.name} asked about ${about}`,
    body: message,
    href: `/status?o=${order.id}`,
    order: order.id,
    stageKey,
    fromName: user.name,
    isDemo: order.isDemo,
  });
  await logActivity(user, {
    kind: "email",
    action: "md_query",
    message: `Asked ${merch.name} about ${about}${mail.ok ? " (emailed)" : ""}`,
    order: order.id,
    stageKey,
  });
  touch();

  if (mail.ok) return { ok: true, emailed: true, message: `Email sent to ${merch.name}` };
  const why = !merch.email ? `${merch.name} has no email address` : !merch.active ? `${merch.name}'s access is switched off` : (mail.error ?? "the email could not be sent");
  return {
    ok: true,
    emailed: false,
    message: `${merch.name} was notified in the app, but no email went out: ${why}.`,
  };
}
