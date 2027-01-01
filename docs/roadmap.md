# Roadmap

Ranked. The first item is next. Shipped work is in the [changelog](../CHANGELOG.md), decisions are in [`adr/`](adr/README.md).

## Next

### 1. Receipts for people who run on a CLI

Claude, Codex, Grok, and OpenCode people have no receipt, because the engine does not run their tools. So the claim that matters most, "I changed these files", has no proof for them.

- **How:** compare the workspace before and after the turn. List the files that changed, and say that the list comes from the disk. Two people can work at once, so a file that both could have changed must say so.
- **Done when:** a scripted CLI person edits a file, claims something else, and the receipt shows the real file.

### 2. Say it when a DM and a room disagree

You tell Coder "use red" in a DM, then tell the room "use blue". Designer never hears about red. Coder is told to mention the conflict, but nothing checks that they do.

- **How:** one line in the reply when a newer DM exists. It never quotes the DM.
- **Done when:** a test has both messages, and the room shows that line without the private text.

### 3. Only this office's window may drive the office

Foreign web pages are refused ([ADR-0064](adr/0064-loopback-rejects-foreign-origins.md)). Another program on the same computer is not. It can post a job that reaches `shell`.

- **How:** a random token for each start, handed to the page and to the CLI.
- **Done when:** a local request without the token gets 403, and `crew say`, Discord, and invited people still work.

### 4. Test what the page does, not what its code says

About 150 assertions look for a piece of text in the page's scripts. They pass when the feature is broken, and fail when a name changes. `office.e2e.ts` drives a real browser. Move them there one feature at a time, and delete the old ones.

### 5. Try the prompts on a real model

Every test uses a scripted model. That proves the engine, not the prompts. A small, paid, manual run over about ten jobs would show whether people stay silent, ask, and report honestly. It never runs in CI.

## Needs a decision from Arda

| Item | What it takes |
|---|---|
| Code signing certificate, so Windows stops warning about an unknown publisher | A yearly fee and an identity check |
| Releases built by GitHub Actions instead of one computer | The update signing key has to be stored as a repository secret |
| macOS and Linux builds | Someone with those computers to test on |

## Housekeeping

- `apps/web/src/capture-shots.ts` and `scripts/capture-floor-shots.ts` predate the demo and overlap with `apps/demo/src/screenshot.ts`.
- Only `hero.png` in `docs/assets` is used.

## Not planned

Electron, a plugin marketplace (MCP is the integration), binding to a public address, skills that load only on demand ([ADR-0021](adr/0021-skill-md-slug-and-prompt.md)), and more CLI adapters.
