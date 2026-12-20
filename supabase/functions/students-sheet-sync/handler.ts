// Request handling for students-sheet-sync, kept free of Deno APIs so the unit
// tests can drive the real paths.
//
// Two modes, one function:
//   * drain     — send every due event now. This is the immediate path: approval,
//                 completion and withdrawal each enqueue a row, and the next
//                 drain sends it.
//   * reconcile — the same drain, then a report: how many rows are held (approved
//                 with no national ID yet), how many failed, and how many
//                 approved students have no row at all. The nightly pass.
//
// Nothing here logs a personal value. The row that goes to the sheet carries the
// data; our log lines carry an event key (an id), an outcome and a code.
//
// Approved registration plan rev 7 (2026-12-20), section 4.4.

export type Locale = 'ar' | 'en';

export interface OutboxRow {
  id: string;
  eventKey: string;
  event: 'approved' | 'data_completed' | 'withdrawn';
  studentId: string | null;
  admissionId: string | null;
  attempts: number;
}

/** One row for the الطلاب tab, keyed by the column codes the sheet maps. */
export type SheetRow = Record<string, string | null>;

export interface SyncNote {
  at: string;
  key: string | null;
  event: string;
  outcome: 'sent' | 'failed' | 'held';
  errorCode: string | null;
  attempt: number;
}

export interface SyncDeps {
  configured: boolean;
  /** The shared secret the caller must present. */
  isAuthorised: (req: Request) => boolean;
  readDue: (limit: number) => Promise<OutboxRow[]>;
  /**
   * Builds the sheet row for one event. 'held' means the sheet's key (the
   * national ID) does not exist yet; 'missing' means the student cannot be
   * built at all and the row must fail loudly rather than send a blank.
   */
  buildRow: (row: OutboxRow) => Promise<SheetRow | 'held' | 'missing'>;
  sendRow: (args: { eventKey: string; row: SheetRow }) => Promise<'ok' | 'failed'>;
  sendNote: (note: SyncNote) => Promise<void>;
  markSent: (id: string, at: string) => Promise<void>;
  markFailed: (id: string, attempts: number, errorCode: string, nextAttemptAt: string) => Promise<void>;
  markHeld: (id: string, nextAttemptAt: string) => Promise<void>;
  countOpen: () => Promise<{ held: number; failed: number; approvedWithoutRow: number }>;
  logCode: (code: string) => void;
}

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;

/** One minute, then five, fifteen, an hour, six hours: a family retries faster than a server. */
export function retryDelayMinutes(attempts: number): number {
  if (attempts <= 1) return 1;
  if (attempts === 2) return 5;
  if (attempts === 3) return 15;
  if (attempts === 4) return 60;
  return 360;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export interface DrainResult {
  considered: number;
  sent: number;
  held: number;
  failed: number;
  missing: number;
}

export function createStudentsSheetSyncHandler(deps: SyncDeps) {
  return async function handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!deps.configured) {
      deps.logCode('config_missing');
      return json({ error: 'unavailable' }, 503);
    }
    if (!deps.isAuthorised(req)) {
      deps.logCode('unauthorised');
      return json({ error: 'unauthorised' }, 401);
    }

    let body: { mode?: unknown; limit?: unknown } = {};
    try {
      body = (await req.json()) as { mode?: unknown; limit?: unknown };
    } catch {
      body = {};
    }
    const mode = body.mode === 'reconcile' ? 'reconcile' : 'drain';
    const requested = typeof body.limit === 'number' ? Math.floor(body.limit) : DEFAULT_LIMIT;
    const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);

    const due = await deps.readDue(limit);
    const result: DrainResult = { considered: due.length, sent: 0, held: 0, failed: 0, missing: 0 };

    for (const row of due) {
      const now = new Date();
      let built: SheetRow | 'held' | 'missing';
      try {
        built = await deps.buildRow(row);
      } catch {
        built = 'missing';
      }

      if (built === 'held') {
        // The sheet's key is the national ID: no key, no row. Hold it and let the
        // nightly reconciliation report the count.
        const nextAttempt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
        await deps.markHeld(row.id, nextAttempt);
        await deps.sendNote({
          at: now.toISOString(),
          key: null,
          event: row.event,
          outcome: 'held',
          errorCode: 'national_id_missing',
          attempt: row.attempts,
        });
        result.held += 1;
        continue;
      }

      if (built === 'missing') {
        const attempts = row.attempts + 1;
        const nextAttempt = new Date(now.getTime() + retryDelayMinutes(attempts) * 60 * 1000).toISOString();
        await deps.markFailed(row.id, attempts, 'row_unavailable', nextAttempt);
        await deps.sendNote({
          at: now.toISOString(),
          key: null,
          event: row.event,
          outcome: 'failed',
          errorCode: 'row_unavailable',
          attempt: attempts,
        });
        result.missing += 1;
        continue;
      }

      let outcome: 'ok' | 'failed' = 'failed';
      try {
        outcome = await deps.sendRow({ eventKey: row.eventKey, row: built });
      } catch {
        outcome = 'failed';
      }

      if (outcome === 'ok') {
        const at = now.toISOString();
        await deps.markSent(row.id, at);
        await deps.sendNote({
          at,
          key: built.studentNationalId ?? null,
          event: row.event,
          outcome: 'sent',
          errorCode: null,
          attempt: row.attempts,
        });
        result.sent += 1;
        continue;
      }

      const attempts = row.attempts + 1;
      const nextAttempt = new Date(now.getTime() + retryDelayMinutes(attempts) * 60 * 1000).toISOString();
      await deps.markFailed(row.id, attempts, 'send_failed', nextAttempt);
      await deps.sendNote({
        at: now.toISOString(),
        key: built.studentNationalId ?? null,
        event: row.event,
        outcome: 'failed',
        errorCode: 'send_failed',
        attempt: attempts,
      });
      result.failed += 1;
    }

    if (mode === 'drain') {
      return json({ mode, ...result }, 200);
    }

    // The nightly pass reports what the sheet cannot show: a complete-looking
    // sheet is not a complete list of students.
    const open = await deps.countOpen();
    deps.logCode('reconciled');
    return json({ mode, ...result, open }, 200);
  };
}
