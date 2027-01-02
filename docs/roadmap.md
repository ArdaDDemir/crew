# Roadmap

Ranked. The first item is next. Shipped work is in the [changelog](../CHANGELOG.md), decisions are in [`adr/`](adr/README.md).

## Next

### 1. Close the network on Windows for good

A command has to ask before it uses the network ([ADR-0087](adr/0087-commands-ask-for-the-network.md)). On Linux no program gets past that. On Windows a program that means harm does, because only an administrator can close it. That takes a second user and a firewall rule, set up once, and a way to remove both. macOS has no sandbox yet: Seatbelt could do all of it, but nobody here can test that.

### 2. Test what the page does, not what its code says

About 150 assertions look for a piece of text in the page's scripts. They pass when the feature is broken, and fail when a name changes. `office.e2e.ts` drives a real browser. Move them there one feature at a time, and delete the old ones.

### 3. Try the prompts on a real model

Every test uses a scripted model. That proves the engine, not the prompts. A small, paid, manual run over about ten jobs would show whether people stay silent, ask, and report honestly. It never runs in CI.

### 4. Keep API keys in the password store of the system

They are plain text in `~/.crew`, so a backup or a synced folder takes them along. Bun can talk to the store of each system. A Linux server has none and keeps the file.

## Needs a decision from Arda

| Item | What it takes |
|---|---|
| Code signing certificate, so Windows stops warning about an unknown publisher | A yearly fee and an identity check |
| Releases built by GitHub Actions instead of one computer | The update signing key has to be stored as a repository secret. In return, everyone could check which source a file came from |
| macOS and Linux builds | Someone with those computers to test on |

## Housekeeping

- Crew.exe keeps painting the floor while it is minimized: WebView2 has to be told that it is hidden (`SetIsVisible`), and the page is not. Notifications and a running job have to survive that.

## Not planned

Electron, a plugin marketplace (MCP is the integration), binding to a public address, skills that load only on demand ([ADR-0021](adr/0021-skill-md-slug-and-prompt.md)), and more CLI adapters.
