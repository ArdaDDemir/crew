# Permissions

## Your OK to a project

A project folder can come from someone else, and its files can start programs, send your messages somewhere, or let people in. When you open one, Crew lists all of that in plain words. Until you agree, nobody works and none of it starts. If a later `git pull` adds something, Crew asks for that line. What you change in Crew yourself needs no OK.

The list can have a line about Git. Git starts programs that the folder `.git` names, some at a plain `git status`. A clone never brings them. If you did not set them up, do not agree: clone the project again, or delete `.git`.

In a terminal: `crew trust`.

## Modes

Four modes on a channel or DM:

| Mode | File writes / workspace shell | MCP / browser |
|---|---|---|
| **supervised** | Ask | Ask |
| **auto-accept** (default) | Allow in the project. Ask for files that start programs later, such as `.git/hooks` and `.vscode` | Ask |
| **auto** | Reviewer model; without a reviewer this becomes supervised | |
| **full-access** | Allow (still hard-denies secrets) | Allow |

Always-deny: files with keys or passwords (`.env`, `~/.ssh`, `.netrc`, …), the settings and logs in `.crew`, `rm -rf /`, `irm`, `curl|iex`. The browser opens only `http` and `https`, and no `.env` URLs.

Crew decides by the file that is really opened. If a folder in the project is a link to somewhere else, the card shows the other place and says that it is outside this project. That asks in every mode.

These rules are for the file tools. Commands have the sandbox.

## The sandbox

On Windows, a command can write only in the project. It cannot read Crew's keys, and cannot change what starts programs later, such as `.git/hooks`. If a command needs more, the person asks you to run it **outside the sandbox**. That is normal for Git Bash, `git push -u`, `bun install` in a workspace, and a commit in a project with Husky. **full-access** does not use the sandbox.

A command can still read your other files and use the network, so use **supervised** for work that you do not trust. Linux and macOS have no sandbox yet.

## Invited people

Whatever the mode of a room, a job from an invited person asks you before it changes a file or runs a command. The question says whose job it is. Only you can allow it.

What they wrote stays in the room, and people read it in your next job there. So set a room that you share to **supervised**.

## Keys

Commands, MCP servers, and CLIs do not get Crew's API key. If a tool prints a secret that Crew knows, from `.env` or the settings of an MCP server for example, the model and the log get `[hidden by Crew]` in its place. That does not stop a command that sends a secret away on purpose.

Crew puts a `.gitignore` into `.crew/`, so you can share people, rooms, and skills in Git without your keys and private messages.

## Always

Always-allow fingerprints live in `.crew/permissions.json`. Settings can add or remove one row. New rooms use `defaultPermissionMode`.

Reviewer first token is `ALLOW` / `DENY` / `ASK` only.
