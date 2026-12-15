// The notification hook for the guardian contact intake (gate readiness).
//
// Today nothing tells anyone that a request arrived; the queue screen says so in
// plain text. This module is the hook, not the delivery: it builds the payload
// and calls a configured webhook, and does nothing at all when no webhook is
// configured.
//
// The payload deliberately carries NO guardian name and NO phone number. A
// notification is a nudge to open the staff queue; the contact details stay in
// the database behind the staff policies, and never travel to a chat channel
// where they cannot be withdrawn.

export interface NotificationPayload {
  event: 'contact_request.created';
  request_id: string | null;
  course_id: string | null;
  locale: string;
  created_at: string;
}

export type NotifyOutcome = 'sent' | 'skipped' | 'failed';

export function buildNotification(row: {
  id?: string | null;
  course_id?: string | null;
  locale?: string;
  created_at?: string | null;
}): NotificationPayload {
  return {
    event: 'contact_request.created',
    request_id: row.id ?? null,
    course_id: row.course_id ?? null,
    locale: row.locale ?? 'ar',
    created_at: row.created_at ?? new Date().toISOString(),
  };
}

export function notificationHasPersonalData(payload: NotificationPayload): boolean {
  return JSON.stringify(payload).match(/guardian_name|phone|\+?\d{8,}/i) !== null;
}

/**
 * POST the payload when a webhook is configured. Never throws: a notification
 * failure must not turn a recorded request into an error for the family.
 */
export async function sendNotification(
  webhookUrl: string | null | undefined,
  payload: NotificationPayload,
  post: (url: string, body: string) => Promise<{ ok: boolean }> = async (url, body) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return { ok: response.ok };
  },
): Promise<NotifyOutcome> {
  if (!webhookUrl) return 'skipped';
  try {
    const result = await post(webhookUrl, JSON.stringify(payload));
    return result.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}
