---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# Keys stay with Crew

## Context and Problem Statement

Crew knows keys: its own for OpenRouter and Discord, those of your CLI accounts, and those of your MCP servers. They went to places that do not need them. We reproduced:

- Every program that Crew started had `OPENROUTER_API_KEY` in its environment. One `env` from a person with `shell`, and the key was in the log and on its way to the model.
- The office page got the environment of every MCP server as plain text.
- A turn of Claude Code wrote `.crew/harness-mcp.json` with those secrets, and left it there.
- In a project that does not ignore `.crew/`, `git add -A` took the log of every private chat, `config.json` with its key, and the sign-ins of the people's browser.
- On Linux and macOS a project can bring a link in the place of a log. Crew wrote through it. In a `.bashrc`, a shell runs the `$(command)` in such a line.

## Decision Outcome

Qualifies 0036, 0037, 0050, 0073.

1. Crew takes its own keys out of its environment at the start, and every program gets the rest. OpenCode and Codex still get `OPENROUTER_API_KEY`, because you can set them up to work with the same variable. `Bun.spawn` without `env` gives a child the environment from before the change, so every call names one, and a test checks that.
2. Crew searches what a tool gives back, and what a CLI says, for the secrets that it knows: its keys, the keys of accounts, and variables with a name like `…_TOKEN` in its environment, in `mcp.json`, and in the project's `.env`. They become `[hidden by Crew]` before the model and the log see them. A call that would write those words back into a file is refused.
3. The page gets only the ends of a secret. Sent back, they mean "not changed".
4. Settings and logs are for your account on the computer only. A link in the place of a settings file is replaced. A log behind a link is neither read nor written.
5. Crew makes `.crew/.gitignore` with the first change in a project, and never touches it again. People, rooms, and skills can go into Git. Keys, private messages, and the browser stay out. A team can take a line away.
6. A CLI finds its MCP servers in a temporary folder that is gone after the turn. The people's browser keeps its sign-ins in `~/.crew/browser/`, one folder for each project.

### Alternatives

- **Take every variable that looks like a key away from commands.** `gh` and `npm publish` would fail and not say why, and a command can read the file with the key anyway.
- **Keep keys in the password store of the system.** Any program that runs as you can read that one too, and a Linux server has none. It helps with backups and can come later.
- **Ignore all of `.crew/`.** A team could not share its people and rooms.

### Limits

- Commands run as you, so one can still find a key, for example in `~/.crew/config.json`. What it prints is searched. If it changes the key first, or sends it over the network, nothing stops it. A sandbox for commands is the next step.
- Short passwords and plain words are not hidden, because they can be part of any text.
- A secret in an argument or in the address of an MCP server shows on the settings page as you typed it.
- Crew does not move an old `.crew/browser`, because a project can bring one. People sign in again, and you can delete what is in that folder except `shots/`, which has the pictures of old chats.

### Confirmation

`secrets.test.ts` starts a command, an MCP server, and a helper program, and looks for the key in each. It also has Git add a whole project. `jsonl-store.test.ts` covers the links, and `run.test.ts` the CLI. The checks for links and file rights run on Linux.
