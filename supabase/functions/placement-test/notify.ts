// The notification hook for the placement test.
//
// Same rule as the contact intake: the payload carries no name, no phone and no
// email. A notification is a nudge to open the staff queue; the contact details
// stay in the database behind the staff policies, where they can be withdrawn.
export interface PlacementNotification {
  event: 'placement_test.completed';
  attempt_id: string;
  achieved_band: string;
  age_band: string;
  locale: string;
}

export type NotifyOutcome = 'sent' | 'skipped' | 'failed';

export function buildNotification(payload: {
  attemptId: string;
  achieved: string;
  ageBand: string;
  locale: string;
}): PlacementNotification {
  return {
    event: 'placement_test.completed',
    attempt_id: payload.attemptId,
    achieved_band: payload.achieved,
    age_band: payload.ageBand,
    locale: payload.locale,
  };
}

export function notificationHasPersonalData(payload: PlacementNotification): boolean {
  return JSON.stringify(payload).match(/name|phone|email|@|\+?\d{8,}/i) !== null;
}

export async function sendNotification(
  webhookUrl: string | null | undefined,
  payload: PlacementNotification,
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
