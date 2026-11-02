# KIO verification notes

Status: limited test; not production-ready. Evidence date: 2026-11-01.

## Tested behavior

The configured origin is `https://kiosapi.com/v1`; configured model IDs are `beam-free` and `minimax-m3.1-flash-free`.

| Request | Observed result | Meaning |
|---|---|---|
| GET `/v1` | HTTP 404, `Invalid URL` | The origin responds; the API root is not a GET operation. |
| GET `/v1/models` without authentication | HTTP 401, `Invalid token` | The request reaches an authentication gate. |
| POST `/v1/chat/completions` without authentication | HTTP 401, `Invalid token` | The chat route is handled and requires authentication. |
| Authenticated POST to `/v1/chat/completions`, model `beam-free` | HTTP 200 with a response ID; no answer text was found in the expected content field | The server accepted the request; a usable text completion is not yet proven. |
| Authenticated POST to `/v1/chat/completions`, model `minimax-m3.1-flash-free` | Client timeout after 30 seconds | No conclusion about model availability or rejection can be drawn. |

The chat test used a synthetic prompt requesting exactly `OK`, with no user, academic, or finance data. The request used the Chat Completions JSON shape (`model`, `messages`, `temperature`, `max_tokens`). The response shape remains unverified.

## External references and limits

- The independent [AI Model Directory — KiosAPI](https://models.agent-one.dev/providers/kiosapi) lists `https://kiosapi.com/v1`, identifies the environment variable name `KIOSAPI_API_KEY`, and lists `beam-free`. The retrieved page did not independently corroborate `minimax-m3.1-flash-free`. This is not official provider documentation and does not establish response schema, SLA, usage limits, or privacy terms.
- The published [Kiosapi.id documentation](https://kiosapi.id/docs) describes a different API host (`https://api.kiosapi.id/v1`) and a different credential format. There is not enough evidence to treat it as documentation for the configured `.com` service or account.
- A complete official contract for the configured `.com` service has not been found in the project package.

## Engineering decision

**Production readiness: rejected for now.** A server-only adapter and mock may be developed, but real calls must stay disabled by default.

Before reconsideration, obtain an official contract from the `.com` provider covering origin, authentication, method/path, request/response schemas, exact model IDs, limits, cost, and data retention. Re-test both models separately and prove an actual text completion. Do not send any personal, academic, guardian, attendance, assessment, or financial data. Never store credentials in client code, source control, logs, screenshots, or reports. Do not infer that a model is free or stable from its model name.
