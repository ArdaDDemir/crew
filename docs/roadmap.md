# Roadmap

Ranked. The first item is next. Shipped work is in the [changelog](../CHANGELOG.md), decisions are in [`adr/`](adr/README.md).

## Next

### 1. Only this office's window may drive the office

Foreign web pages are refused ([ADR-0064](adr/0064-loopback-rejects-foreign-origins.md)). Another program on the same computer is not. It can post a job that reaches `shell`.

- **How:** a random token for each start, handed to the page and to the CLI.
- **Done when:** a local request without the token gets 403, and `crew say`, Discord, and invited people still work.

### 2. Test what the page does, not what its code says

About 150 assertions look for a piece of text in the page's scripts. They pass when the feature is broken, and fail when a name changes. `office.e2e.ts` drives a real browser. Move them there one feature at a time, and delete the old ones.

### 3. Try the prompts on a real model

Every test uses a scripted model. That proves the engine, not the prompts. A small, paid, manual run over about ten jobs would show whether people stay silent, ask, and report honestly. It never runs in CI.

## Needs a decision from Arda

| Item | What it takes |
|---|---|
| Code signing certificate, so Windows stops warning about an unknown publisher | A yearly fee and an identity check |
| Releases built by GitHub Actions instead of one computer | The update signing key has to be stored as a repository secret |
| macOS and Linux builds | Someone with those computers to test on |

## Housekeeping

- Crew.exe keeps painting the floor while it is minimized: WebView2 has to be told that it is hidden (`SetIsVisible`), and the page is not. Notifications and a running job have to survive that.
- `apps/web/src/capture-shots.ts` and `scripts/capture-floor-shots.ts` predate the demo and overlap with `apps/demo/src/screenshot.ts`.
- Only `hero.png` and `night.png` in `docs/assets` are used.

## Not planned

Electron, a plugin marketplace (MCP is the integration), binding to a public address, skills that load only on demand ([ADR-0021](adr/0021-skill-md-slug-and-prompt.md)), and more CLI adapters.
