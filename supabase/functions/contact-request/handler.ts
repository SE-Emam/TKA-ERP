// HTTP handler for the guardian contact intake, with its collaborators injected
// (gate readiness: a rate-limited write path in front of the database).
//
// The database remains the final authority: its insert policy refuses every
// write while the activation gate is closed, and the row constraints (consent,
// phone shape, name length, status new) still apply. This function adds what a
// database cannot: a per-source limit, because PostgREST never passes the client
// address to a policy.
//
// Order of checks: method, configuration, payload shape, gate, per-source
// counter, insert, notification. A closed gate refuses before any counter is
// touched, so a closed intake cannot be used to burn someone else's allowance.

import { hashSource, parseClientSource } from '../_shared/nationalId.ts';
import { sendNotification, type NotifyOutcome } from './notify.ts';
import { validateContactRequest, type ContactRequestRow } from './payload.ts';

export type Stage =
  | 'payload:rejected'
  | 'gate:closed'
  | 'throttle:refused'
  | 'insert:failed'
  | 'insert:ok'
  | 'notify:sent'
  | 'notify:skipped'
  | 'notify:failed';

export interface IntakeDeps {
  configured: boolean;
  maxPerSource: number;
  /** True when the intake accepts new requests. */
  readGate: () => Promise<boolean>;
  /** Count one attempt for this source and return the new count. */
  recordSource: (sourceHash: Uint8Array) => Promise<number>;
  /** Insert with the anonymous key, so the database policy still decides. */
  insert: (row: ContactRequestRow) => Promise<{ id: string | null; created_at: string | null }>;
  /** Notification outcome, or 'skipped' when no webhook is configured. */
  notify: (row: ContactRequestRow, saved: { id: string | null; created_at: string | null }) => Promise<NotifyOutcome>;
  log: (stage: Stage) => void;
  sourceOf?: (req: Request) => string | null;
  hashSourceOf?: (source: string) => Promise<Uint8Array>;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function createContactRequestHandler(deps: IntakeDeps) {
  const sourceOf = deps.sourceOf ?? ((req: Request) => parseClientSource(req.headers));
  const hashOf = deps.hashSourceOf ?? hashSource;

  return async function handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    if (!deps.configured) return json({ error: 'intake is not configured' }, 503);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      deps.log('payload:rejected');
      return json({ error: 'invalid request' }, 400);
    }

    const validated = validateContactRequest(body);
    if (!validated.ok) {
      deps.log('payload:rejected');
      return json({ error: validated.error }, validated.status);
    }

    let gateOpen = false;
    try {
      gateOpen = await deps.readGate();
    } catch {
      gateOpen = false;
    }
    if (!gateOpen) {
      deps.log('gate:closed');
      return json({ error: 'the intake is closed' }, 409);
    }

    const source = sourceOf(req);
    if (!source) {
      deps.log('throttle:refused');
      return json({ error: 'too many requests' }, 429);
    }
    try {
      const attempts = await deps.recordSource(await hashOf(source));
      if (attempts > deps.maxPerSource) {
        deps.log('throttle:refused');
        return json({ error: 'too many requests' }, 429);
      }
    } catch {
      deps.log('throttle:refused');
      return json({ error: 'too many requests' }, 429);
    }

    let saved: { id: string | null; created_at: string | null };
    try {
      saved = await deps.insert(validated.row);
    } catch {
      deps.log('insert:failed');
      return json({ error: 'the request could not be recorded' }, 502);
    }
    deps.log('insert:ok');

    // The notification never decides the request's fate.
    let outcome: NotifyOutcome = 'skipped';
    try {
      outcome = await deps.notify(validated.row, saved);
    } catch {
      outcome = 'failed';
    }
    deps.log(outcome === 'sent' ? 'notify:sent' : outcome === 'failed' ? 'notify:failed' : 'notify:skipped');

    return json({ ok: true }, 201);
  };
}

export { sendNotification };
