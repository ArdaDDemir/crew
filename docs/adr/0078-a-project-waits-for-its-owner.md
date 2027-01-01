---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A project waits for its owner

## Context and Problem Statement

`.crew/` is a folder in the project, so it comes with a clone, a zip, or a `git pull`. It decides what happens without a question: which programs start, where messages and the API key go, which commands are always allowed, who may write from outside. Crew did all of it as soon as the folder was open. We built such a project and opened it:

- A program in `mcp.json` ran with the first message. The `binary` in `providers.json` ran when the list of models opened.
- The `baseUrl` in `config.json` got the user's own API key.

The CLIs add to this. Claude Code asks if you trust a folder, but [not when it is started with `-p`](https://code.claude.com/docs/en/headless.md), as Crew does. OpenCode [loads plugins from the project](https://opencode.ai/en/docs/plugins). So the hooks and plugins of a project start with them. That is from their documentation. We did not run it.

Claude Code had the first two kinds ([CVE-2025-59536, CVE-2026-21852](https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/)). Cursor asked once and then not when the command behind the answer changed ([CVE-2025-54136](https://research.checkpoint.com/2025/cursor-vulnerability-mcpoison/)).

## Decision Outcome

Qualifies 0018, 0035, 0036, 0049, 0051.

1. `project-powers.ts` lists what the files of a project turn on, in plain words: programs, addresses, modes that do not ask, guests, people. It reads them with the code that uses them.
2. The owner agrees to the list. Until then nobody works: `say`, `dm`, and every route that starts a program of the project answer 403, a turn that has not started fails, Discord is not connected, and the project's `baseUrl`, `apiKey`, and default mode are not used. Reading and changing settings is possible, so the owner can look and turn things off first.
3. Each line has an id, the hash of what it stands for, also of what it does not show, such as the value of a variable. A new or changed line waits again, and only that line is shown.
4. The ids are in `~/.crew/trust/`, one file for each project path. A project cannot agree for itself.
5. What the owner changes in Crew is agreed to by that, and taken back when they take it back. The same goes for a room that a person makes with an allowed tool. A change by any other way waits, also during a run. So a person who edits a setting with `shell` gains nothing.
6. The page asks when it opens and when a message is sent, and the message stays in the field. In a terminal it is `crew trust`.

### Alternatives

- **Trust the folder once, like an editor does.** Simple, but a later `git pull` can add a program. That is the Cursor case.
- **Keep these settings in the home folder.** A team could not share its office in the repository any more.
- **Ask for each program when it starts.** The questions come in the middle of work, and there is no one to answer on Discord.

### Limits

- People have one line for all of them. After the OK, the project can add people and change what they are told, and so can a `git pull`.
- The content of a program that is in the project is not compared. `node tools/server.js` is the same line when that file changes.
- Someone with `shell` runs as you. They can write the file in the home folder.
- An agreement belongs to a path. Another project at the same path inherits the lines that are equal.

### Confirmation

`project-trust.test.ts` opens a hostile project, calls every route, and checks that no program started and no request left. After the OK the same trap works. `office.e2e.ts` does it in a real Chrome.
