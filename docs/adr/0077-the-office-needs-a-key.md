---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The office needs a key

## Context and Problem Statement

A request without a token was the owner ([ADR-0048](0048-crew-serve-loopback.md), [ADR-0055](0055-guest-cannot-write-office.md)). [ADR-0064](0064-loopback-rejects-foreign-origins.md) refused web pages from elsewhere. Everything else on the computer could still use the office, and we reproduced it:

- A person in an `auto-accept` room ran `curl` and set that room to `full-access`.
- Any program, also one of another user of the computer, could give a job that runs `shell`, and could read the MCP settings with their secrets.
- An invited person left their invite out of the request and was the owner. With the invite they could read the owner's private messages and write as a bot.

OpenCode had the first two in 2026 ([CVE-2026-22812](https://nvd.nist.gov/vuln/detail/CVE-2026-22812)).

## Decision Outcome

Qualifies 0047, 0048, 0054, 0055, 0064.

1. The office makes a random key at each start and prints it in a link: `crew ui  http://127.0.0.1:7734/#key=…`. Every `/api` request needs it as `Authorization: Bearer`, reads too. Only `GET /api/health` is open. Anything else is 401 before the body is read.
2. The key stands after the `#`, which a browser does not send. The page keeps it in `localStorage`, takes it out of the address bar, and shows a lock screen when it has no valid key.
3. Crew.exe reads the link from the output of the engine it started. Its log gets the address without the key.
4. An invite is the other credential. It makes you that person, also in a browser that has the key. Without either you are nobody.
5. A route belongs to the owner unless it says `access: "guest"`, so a new route starts closed. An invited person reads the rooms, writes in them, has private chats of their own, and stops what they started. They do not see other people's private chats, the settings, or the project path. They can deny a question and not allow it, because what runs on this computer is the owner's decision.
6. `EventSource` and `<img>` cannot send a header. The page reads the stream and the screenshots with `fetch`. `page-scripts.test.ts` allows `fetch` in two files only.

### Alternatives

- **A cookie.** Cookies are not separated by port, so every other local server would get the key.
- **A key in a file, the same after each start.** The link would stay valid, and so would a stolen one. A person with `shell` could read the file.
- **The key as `?key=`.** It ends up in the history and in the `Referer`.

### Limits

A program that runs as you can read the browser's profile and the memory of the engine. The key stops those that only have to send a request. It is not a sandbox.

### Confirmation

`office-key.test.ts` asks every route without the key, with an invite, and from a bot's `curl`. `office.e2e.ts` opens the lock screen and an invited person's page in a real Chrome.
