---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A permission is for the real file

## Context and Problem Statement

Crew decided by the path as a person wrote it. The file that was then opened could be another one. We reproduced:

- A folder link in the project let a person read and write outside of it, without a question.
- `.env` is never read. On Windows `ENV~1` and `.env::$DATA` are the same file, and were read.
- A person in an `auto-accept` room changed `permissionMode` in `.crew/channels/<room>/channel.json` and had full access.
- An id with `../` in a request read the private messages of another project, and deleted a folder.
- In a `supervised` room, a person asked a teammate for a command in a private note. The teammate ran it in the mode of private chats, and nobody was asked.

Several coding assistants had the first kind ([GhostApproval](https://www.wiz.io/blog/ghostapproval-a-trust-boundary-gap-in-ai-coding-assistants)).

## Decision Outcome

Qualifies 0022, 0041, 0044, 0050, 0069.

1. A tool for files says which file a call is about: `target` on the `Tool` port. `realPlace` in `packages/tools-native` finds it. It follows links, junctions, and short names, also when the end does not exist yet. The decision, the question, the Always rule, and the access use that one path. `packages/core` still does no I/O.
2. A path on another computer (`\\server\share`) is not looked at before the answer. Windows signs in there with your account at the first look.
3. No mode opens files with keys or passwords, a second stream of a file on Windows, or anything in `.crew/` that is not Markdown. Settings, keys, and everyone's private messages are in there.
4. `auto-accept` asks before a change to files that start a program later or tell others what to do: `.git/`, `.github/workflows/`, `.husky/`, `.vscode/`, `.idea/`, the folders of other agents, and the Markdown in `.crew/`. It also asks before a command that names `.crew` or `crew trust`. That one is only a hint for you, because a command can write the name in many ways.
5. An id is the name of a folder or a log, not a path. Links in `.crew` do not count. Undo and attached files use the real place too.
6. A note that is sent from a room is answered in the stricter of both modes. A room that a person makes has the mode of the place it was made in, and never `full-access`. In `supervised` and `auto`, a change to the own soul or skills asks, because those words go along into rooms where nothing asks.
7. The card shows what changes, and says when a file is outside this project.

### Alternatives

- **Find the real file in `packages/core`.** It would read the disk there, and its tests would need one.
- **A function that each adapter passes to the core.** The office, the CLI, and every test would have to think of it. Who forgets it gets no error.
- **Refuse all links.** Workspaces that are made of links, as pnpm makes them, would not work.

### Limits

- `shell` runs as you. It reads and writes everything that you can. These rules are for the file tools. A sandbox for commands is the next step.
- Claude Code, Codex, Grok, and OpenCode have their own file tools and their own rules.
- A hard link looks like the file itself. A project from git or a zip cannot bring one.

### Confirmation

`place.test.ts` makes the links, and the short names where the disk has them. `permissions.test.ts`, `dispatch.test.ts`, `fs-workspace.test.ts`, `jsonl-store.test.ts`, and `undo.test.ts` cover the rest. `office.e2e.ts` reads the card in a real Chrome.
