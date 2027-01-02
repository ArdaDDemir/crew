# Versioning (0.x)

Current release: **0.19.0** (`package.json`, tag `v0.19.0`). Newer work after that lives in `CHANGELOG.md` `[Unreleased]`. The app reads its version from the root `package.json`. The desktop files repeat it for the installer. No `VERSION` file. Started at 0.1.0.

Until 1.0, the public surface may change. We still announce breaks.

## What counts as public API

1. CLI flags and subcommands
2. Config file schema (`.crew/config.json`, `~/.crew/config.json`, `.crew/jobs.json`, `.crew/providers.json`, `.crew/permissions.json`, `.crew/humans.json`, `.crew/floor.json`, `.crew/looks.json`)
3. Session JSONL `v` field and event `type` set
4. Skill / bot / channel markdown frontmatter we honor
5. Permission mode names

## Bumps

| Change | Version |
|---|---|
| Bugfix, docs, internal refactor | patch (`0.1.0` → `0.1.1`) |
| User-visible feature | minor (`0.1.1` → `0.2.0`) |
| Break a public API item above | minor (`0.1.x` → `0.2.0`) until 1.0 |
| Promise we will keep the API a year | only then `1.0.0` |

1.0 requires: CLI + config + JSONL + ports frozen, and a second adapter (desktop or Discord) using the same core without rewriting it.

## Commits

Conventional Commits on squash to `main`:

- `fix:` → patch
- `feat:` → minor if user-visible, else patch
- `feat!:` or `BREAKING CHANGE:` → always minor in 0.x

## Release ritual

1. Move `[Unreleased]` in `CHANGELOG.md` to `[0.N.0] - YYYY-MM-DD`
2. Bump the version in `package.json`, `apps/desktop/src-tauri/tauri.conf.json`, `Cargo.toml`, and `Cargo.lock`, and the links in `docs/wiki`
3. Commit `chore: release 0.N.0`
4. `bun run check:deps`, then `bun run desktop:build`. It fails if the installer lacks the engine, or if foreign code could see the key that signs updates
5. `bun run desktop:smoke`, then again on a copy installed from the setup.exe: `bun run desktop:smoke <folder>\Crew.exe`
6. Merge, tag `v0.N.0`, and attach the setup.exe, the MSI, both `.sig` files, the portable zip, and `dist/latest.json`
7. Install the previous version in a spare folder and let it update itself. Nothing else tests the live feed
