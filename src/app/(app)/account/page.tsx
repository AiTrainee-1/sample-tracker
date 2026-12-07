import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { changePassword } from "@/app/actions/account";
import { ActionForm, SubmitButton, TextField } from "@/components/ui/form";
import { Avatar, Card, KeyValue, PageHeader } from "@/components/ui/primitives";
import { requireUser } from "@/lib/dal";
import { ROLE_INFO } from "@/lib/roles";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const info = ROLE_INFO[user.role];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={info.portal} title="My account" icon="UserCog" tone={info.tone} />
      <Card className="mb-6 p-6">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} tone={info.tone} size="lg" />
          <div>
            <p className="text-lg font-extrabold text-ink-900">{user.name}</p>
            <p className="text-sm text-ink-500">
              @{user.username} · {info.label}
            </p>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-2">
          <KeyValue label="Responsibilities">{info.description}</KeyValue>
          <KeyValue label="Access">{user.role === "md"
              ? "Monitoring, TNA sheet, chat, and emailing merchandisers about a stage"
              : user.role === "admin"
                ? "Users, Gmail follow-ups, sample orders and every monitoring view"
                : "Sample orders, buyers, stage updates and bulk conversion"}</KeyValue>
        </dl>
      </Card>
      <Card className="p-6">
        <h2 className="mb-1 flex items-center gap-2 text-[15px] font-bold text-ink-900">
          <KeyRound className="size-4 text-brand" /> Change password
        </h2>
        {user.isSystemAdmin ? (
          <p className="text-sm text-ink-500">You are signed in as the default administrator. Its password is set with ADMIN_PASSWORD in the server environment.</p>
        ) : (
          <ActionForm action={changePassword} className="mt-4 space-y-4">
            <TextField name="current" type="password" label="Current password" autoComplete="current-password" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField name="password" type="password" label="New password" autoComplete="new-password" required hint="At least 8 characters" />
              <TextField name="confirm" type="password" label="Repeat new password" autoComplete="new-password" required />
            </div>
            <div className="flex justify-end">
              <SubmitButton pendingLabel="Saving…">Update password</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
