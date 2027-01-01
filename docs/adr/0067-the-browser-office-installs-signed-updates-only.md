---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The browser office installs signed updates only

## Context and Problem Statement

`ADR-0062` gave the two surfaces different updaters. Crew.exe checks a minisign signature before it installs. The browser office did not: `POST /api/update-install` took a URL from the request, downloaded it to a fixed folder in `%TEMP%`, and ran it. Anything able to call the office could run any program, and so could anyone who replaced the file on its way.

## Decision Outcome

Amends `ADR-0062`, point 2.

1. The endpoint takes no URL. The office looks the update up in its own feed.
2. The signature comes from the manifest, or from the `.sig` file next to the setup.exe on a GitHub release. It is checked against the same public key that Crew.exe uses. A test keeps the two copies equal.
3. The signed comment must name the offered version, so an old release cannot be served as a new one.
4. No signature, a wrong one, or a file that is not a setup.exe: nothing runs, and the office says why.
5. The checked file goes to a new random folder.

A custom `updateUrl` must serve files signed with the release key. A fork replaces the key in `update-install.ts` and `tauri.conf.json`.

### Alternatives

- **Only open the release page.** It is simpler, but then nobody checks the file.
- **A SHA-256 in the manifest.** Whoever can change the file can change the hash.

### Confirmation

`apps/web/src/update-install.test.ts`: changed file, foreign key, no signature, and an old version are each refused, and nothing is launched.
