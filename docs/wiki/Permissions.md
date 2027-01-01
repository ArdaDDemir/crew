# Permissions

## Your OK to a project

A project folder can come from someone else, and its files can start programs, send your messages somewhere, or let people in. When you open one, Crew lists all of that in plain words. Until you agree, nobody works and none of it starts. If a later `git pull` adds something, Crew asks for that line. What you change in Crew yourself needs no OK.

In a terminal: `crew trust`.

## Modes

Four modes on a channel or DM:

| Mode | File writes / workspace shell | MCP / browser |
|---|---|---|
| **supervised** | Ask | Ask |
| **auto-accept** (default) | Allow in workspace | Ask |
| **auto** | Reviewer model; without a reviewer this becomes supervised | |
| **full-access** | Allow (still hard-denies secrets) | Allow |

Always-deny: `.env`, `~/.ssh`, `rm -rf /`, `irm`, `curl|iex`. Browser: `file://`, `chrome://`, `javascript:`, `.env` URLs.

Always-allow fingerprints live in `.crew/permissions.json`. Settings can add or remove one row. New rooms use `defaultPermissionMode`.

Reviewer first token is `ALLOW` / `DENY` / `ASK` only.
