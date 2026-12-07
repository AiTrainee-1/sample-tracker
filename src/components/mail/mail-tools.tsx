"use client";

import { PlugZap, Send, SendHorizonal } from "lucide-react";
import { runFollowUpsNow, sendTestEmail, testMailConnection } from "@/app/actions/mail";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton, TextField } from "@/components/ui/form";
import { IconTile, buttonStyles } from "@/components/ui/primitives";

/** Header actions on the Gmail Follow-ups page. */
export function MailTools({ canSend, defaultTo }: { canSend: boolean; defaultTo: string }) {
  return (
    <>
      <ActionButton action={testMailConnection} variant="secondary" size="md" title="Log in to Gmail without sending anything" eta={5} pendingLabel="Connecting…">
        <PlugZap /> Test connection
      </ActionButton>
      <Dialog
        title="Send a test email"
        description="Checks that Gmail delivers to a real inbox."
        icon={<IconTile name="Send" tone="orange" />}
        size="sm"
        trigger={
          <button type="button" className={buttonStyles("secondary", "md")} disabled={!canSend}>
            <Send /> Send test email
          </button>
        }
      >
        <TestEmailForm defaultTo={defaultTo} />
      </Dialog>
      <ActionButton
        action={runFollowUpsNow}
        variant="primary"
        size="md"
        eta={8}
        pendingLabel="Sending follow-ups…"
        confirm="Send today's follow-up reminders to every merchandiser now? (The scheduled run will then skip today.)"
      >
        <SendHorizonal /> Send follow-ups now
      </ActionButton>
    </>
  );
}

function TestEmailForm({ defaultTo }: { defaultTo: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={sendTestEmail} onSuccess={close} className="space-y-4">
      <TextField name="to" type="email" label="Send to" required defaultValue={defaultTo} placeholder="you@yourcompany.com" autoFocus />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={buttonStyles("ghost")}>
          Cancel
        </button>
        <SubmitButton pendingLabel="Sending…" eta={6}>
          <Send /> Send
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
