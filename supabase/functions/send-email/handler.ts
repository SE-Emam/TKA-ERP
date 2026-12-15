// HTTP handler for the send-email function, with its collaborators injected.
//
// Keeping the handler free of Deno and network APIs means the whole request
// path can be exercised by unit tests with stub identity, stub role and stub
// delivery: a refused or failed request must never reach the mail step.
//
// Every response is a fixed string. Nothing from the request, and nothing from
// a failing dependency, is echoed back.

import { authoriseSender, prepareMessage, type Caller } from './message.ts';

/** Fixed log categories. Raw error strings and request values are never logged. */
export type Stage =
  | 'authenticate:failed'
  | 'authorise:denied'
  | 'payload:rejected'
  | 'deliver:failed';

export interface SendEmailDeps {
  /** True only when the mail credentials and the project URL are present. */
  configured: boolean;
  /** Envelope sender taken from the environment. */
  from: string;
  /** Resolve the caller's identity and administrator status, or null. */
  authenticate: (req: Request) => Promise<Caller | null>;
  /** Perform the SMTP conversation. Must not return server replies. */
  deliver: (to: string, data: string) => Promise<void>;
  /** Fixed stage categories only: never request values or raw error strings. */
  log: (stage: Stage) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function createSendEmailHandler(deps: SendEmailDeps) {
  return async function handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

    if (!deps.configured) return json({ error: 'mail is not configured' }, 503);

    let caller: Caller | null = null;
    try {
      caller = await deps.authenticate(req);
    } catch {
      caller = null;
    }
    if (!caller || !caller.id) {
      deps.log('authenticate:failed');
      return json({ error: 'missing or invalid session' }, 401);
    }

    const permitted = authoriseSender(caller);
    if (!permitted.ok) {
      deps.log('authorise:denied');
      return json({ error: permitted.error }, permitted.status);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      deps.log('payload:rejected');
      return json({ error: 'invalid json' }, 400);
    }

    const prepared = prepareMessage(body, deps.from);
    if (!prepared.ok) {
      deps.log('payload:rejected');
      return json({ error: prepared.error }, prepared.status);
    }

    try {
      await deps.deliver(prepared.to, prepared.data);
    } catch {
      deps.log('deliver:failed');
      return json({ ok: false, error: 'message could not be sent' }, 502);
    }

    return json({ ok: true }, 200);
  };
}
