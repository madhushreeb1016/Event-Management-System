/**
 * Email delivery adapter placeholder.
 *
 * Replace this with the provider-backed implementation when the project chooses
 * an email service. Announcements currently create in-app notification rows via
 * the send_event_announcement database RPC.
 */
export type EmailMessage = { to: string; subject: string; text: string };

export async function sendEmail(_message: EmailMessage): Promise<{ sent: false; reason: string }> {
  return {
    sent: false,
    reason: "Email provider is not configured. The in-app notification was created successfully.",
  };
}
