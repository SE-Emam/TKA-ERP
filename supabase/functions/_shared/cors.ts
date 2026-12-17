// CORS for the public edge functions.
//
// The browser calls these functions cross-origin: the site is served from
// https://tka-egypt.com and the function from <project>.supabase.co. A POST with
// an apikey and an authorization header is not a "simple" request, so the
// browser sends an OPTIONS preflight first. A function that answers only POST
// fails that preflight and the browser never sends the real request, which is
// what happened to certificate-lookup on 2026-12-16: the function was deployed
// and healthy, and the browser reported a CORS error.
//
// This module only produces headers. It does not decide anything about the
// request, and it never loosens a refusal: an error response carries the same
// CORS headers as a success, so the browser can read the refusal instead of
// reporting a network failure.

/** The one origin allowed to read these responses. */
export const ALLOWED_ORIGIN = 'https://tka-egypt.com';

/** The headers the site's client actually sends. */
export const ALLOWED_HEADERS = 'content-type, apikey, authorization, x-client-info';

export const ALLOWED_METHODS = 'POST, OPTIONS';

/** How long a browser may cache the preflight answer. */
const MAX_AGE_SECONDS = '86400';

/**
 * Headers for a response to this request. `Access-Control-Allow-Origin` is only
 * present when the caller's origin is the site or when there is no origin at all
 * (a server-side call, which CORS does not apply to).
 */
export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Max-Age': MAX_AGE_SECONDS,
    Vary: 'Origin',
  };
  if (!origin || origin === ALLOWED_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = ALLOWED_ORIGIN;
  }
  return headers;
}

/** The answer to a preflight: no body, no work, no counter consumed. */
export function preflightResponse(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}
