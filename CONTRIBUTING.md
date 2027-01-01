# Contributing

Read [`AGENTS.md`](./AGENTS.md) first. That file is what other AIs must follow.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>[optional scope]: <description>
```

Types we use: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`.

Breaking: `feat!:` or a `BREAKING CHANGE:` footer. In 0.x that is a **minor** bump. See `docs/versioning.md`.

## Architecture decisions

Irreversible choices go in `docs/adr/` as the next `NNNN-kebab.md` (index: `docs/adr/README.md`; the next number is in `AGENTS.md`). Accepted ADRs are not rewritten; supersede or qualify them.

User-visible change: a bullet under `CHANGELOG.md` `[Unreleased]`. The current version is in the root `package.json`. Release ritual: `docs/versioning.md`.

## Tests

TDD: failing test first, then minimal production code. Domain tests do not call OpenRouter. Use a scripted fake provider.

```
bun run check   # typecheck + tests, same as CI
bun run check:deps   # known holes in the packages
bun run demo    # the office without an API key
bun run ui
```

`bun run ui` prints a link with the key of this start. Without it the page is locked ([ADR-0077](docs/adr/0077-the-office-needs-a-key.md)). Core tests never call OpenRouter.

With `bun run ui` already up:

```
bun run tour/visual.ts <the link it printed>
```

Chrome headless checks jump, context menu, Settings (Providers / Jobs / MCP), and slash palette.
