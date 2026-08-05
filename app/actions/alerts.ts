"use server";

import { revalidatePath } from "next/cache";

import { drainOutbox, resetAlertForRetry, sendMail } from "@/lib/mailer";

export interface ActionResult {
  success: boolean;
  message?: string;
  error?: string;
}

export async function sendTestEmailAction(): Promise<ActionResult> {
  const result = await sendMail(
    "[Award Watch] Test message",
    [
      "This is a test from Award Watch.",
      "",
      "If you are reading it, SMTP is configured correctly and alerts will",
      "reach you. Real alerts are sent at most once per watch per check, and",
      "only when something actually changes.",
    ].join("\n")
  );

  return result.ok
    ? { success: true, message: "Test email sent." }
    : { success: false, error: result.error };
}

export async function drainOutboxAction(): Promise<ActionResult> {
  const result = await drainOutbox();
  revalidatePath("/alerts");

  if (result.skipped) {
    return { success: false, error: result.reason };
  }

  return {
    success: result.failed === 0,
    message: `Attempted ${result.attempted}, sent ${result.sent}, failed ${result.failed}.`,
    error: result.failed > 0 ? `${result.failed} failed to send.` : undefined,
  };
}

export async function retryAlertAction(id: number): Promise<ActionResult> {
  resetAlertForRetry(id);
  const result = await drainOutbox();
  revalidatePath("/alerts");

  return result.sent > 0
    ? { success: true, message: "Sent." }
    : { success: false, error: "Still failing — check the error on the alert." };
}
