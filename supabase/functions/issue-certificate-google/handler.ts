// HTTP handler for issue-certificate-google, with its collaborators injected.
//
// The request path is the same shape as send-email's (finding A3): method,
// configuration, session, server-side grant, payload, forward. Everything that
// touches Deno or the network is injected, so the unit tests exercise the whole
// path with stubs and nothing leaves the process.
//
// Contract (finding G5): the form, the sheet and the Apps Script agree on
// Name | ID | Date | Program | Level | MK. The national ID is validated, passed
// upstream as the sheet expects, and never logged, echoed or returned.
//
// Every response is a fixed string. Nothing from the request and nothing from
// the upstream reply is echoed back.

import { toScriptParams, validateIssuePayload } from './payload.ts';

/** Fixed log categories. Field values and raw error strings are never logged. */
export type Stage =
  | 'authenticate:failed'
  | 'authorise:denied'
  | 'payload:rejected'
  | 'upstream:failed';

export interface Caller {
  id: string | null;
}

export interface IssueDeps {
  /** True only when the script URL and the project credentials are present. */
  configured: boolean;
  /** Resolve the caller's identity, or null when the session is missing. */
  authenticate: (req: Request) => Promise<Caller | null>;
  /** Server-side check of the certificates.issue permission, with the caller's
   *  own token. Never trusts a client-supplied flag. */
  authorise: (caller: Caller) => Promise<boolean>;
  /** Forward the allow-listed fields to the Apps Script endpoint. */
  forward: (params: URLSearchParams) => Promise<{ ok: boolean }>;
  /** Fixed stage categories only: never request values or error strings. */
  log: (stage: Stage) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function createIssueCertificateHandler(deps: IssueDeps) {
  return async function handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

    if (!deps.configured) return json({ error: 'issuer is not configured' }, 503);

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

    let permitted = false;
    try {
      permitted = await deps.authorise(caller);
    } catch {
      permitted = false;
    }
    if (!permitted) {
      deps.log('authorise:denied');
      return json({ error: 'not authorized to issue certificates' }, 403);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      deps.log('payload:rejected');
      return json({ error: 'invalid json' }, 400);
    }

    const validated = validateIssuePayload(body);
    if (!validated.ok) {
      deps.log('payload:rejected');
      return json({ error: validated.error }, validated.status);
    }

    try {
      const upstream = await deps.forward(toScriptParams(validated.fields));
      if (!upstream.ok) {
        deps.log('upstream:failed');
        return json({ ok: false, error: 'issuer rejected the request' }, 502);
      }
    } catch {
      deps.log('upstream:failed');
      return json({ ok: false, error: 'issuer request failed' }, 502);
    }

    // Success carries no field values: not the serial, not the national ID.
    return json({ ok: true }, 200);
  };
}
