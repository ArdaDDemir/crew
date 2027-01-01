---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The loopback office rejects foreign origins

## Context and Problem Statement

`ADR-0048` binds the office to `127.0.0.1` and treats a missing token as the owner. That keeps other machines out. It does not keep out a web page open in the owner's own browser.

Any site could `fetch("http://127.0.0.1:7734/api/say", { method: "POST" })` with a `text/plain` body. That is a simple request, so there is no preflight. CORS hides the reply but the request still runs, and on `auto-accept` a bot may run shell. We reproduced it: a request with `Origin: https://evil.example` created a bot and a channel, then wrote a file through the `shell` tool. A DNS name that resolves to `127.0.0.1` could also read every reply.

## Decision Outcome

Qualifies `ADR-0017`, `ADR-0048`. `apps/web/src/guard.ts` runs before routing. A refused request is HTTP 403.

1. **Host** must be `127.0.0.1`, `localhost`, or `[::1]`, on any port. This applies to pages and to the API. It stops DNS rebinding.
2. **Origin**, when present on `/api/*`, must equal the office itself or the one `--cors` origin. Another port on this machine is another origin. `null` is refused.
3. **Sec-Fetch-Site**, when there is no Origin, must be `same-origin` or `none`. This covers `<img src>` GETs, because `/api/mcp/tools` starts processes.
4. Clients that send none of these headers (curl, the CLI, tests) pass. They already run as the user.

### Alternatives

- **A token for the owner too.** Stronger, because it also covers other local processes. It changes how Crew.exe and `bun run ui` start, so it belongs with a public bind, which is still parked.
- **Require `Content-Type: application/json`.** It forces a preflight, but does nothing about DNS rebinding.

### Confirmation

`apps/web/src/guard.test.ts` replays the attack end to end and asserts that the file is not written.
