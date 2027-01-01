---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The receipt of a CLI person comes from the disk

Amends [ADR-0065](0065-turn-receipts.md) (point 6), [ADR-0069](0069-undo-a-turn.md), and [ADR-0070](0070-tokens-and-cost-on-the-receipt.md), which say that CLI people have no receipt.

## Context and Problem Statement

A receipt is built from the tool calls that the engine runs. Claude Code, Codex, Grok, and OpenCode run their own tools, so their people had no receipt and no undo. "I changed these files" was only a claim.

## Decision Outcome

Crew compares the project folder before and after such a turn.

1. `DiskWatch` is a port in `packages/core/src/disk.ts`. `FolderWatch` in `packages/workspace-fs` implements it. Core gets texts and returns the receipt; it touches no file.
2. In a repository the files are those that git tracks or would track. Without git they are all files except `node_modules` and a few folders like it. `.git` and `.crew` are never compared.
3. Each difference is one `file.changed` event, written before `turn.receipt`. It holds patches in the form that undo already reads. The receipt gets `disk`, which says that the list comes from a comparison.
4. **Two people at once.** Everyone who could write to the folder during the turn is named in `disk.alongside`. That includes people on OpenRouter, from their first tool that can write. Such a receipt has no undo, because it could take a colleague's work.
5. Undo is offered only if the log has the full text of every change. A deleted file comes back, unless there is a new one at that path.
6. Denied paths such as `.env` are listed if they change. Their text is never read or logged.
7. The comparison runs after a failed or stopped turn too.

### Limits

- A change that you make yourself during the turn is in the list. The question before the undo says so.
- People in another Crew process, such as `crew say` next to an open office, are not named in `alongside`.
- Files that git ignores, submodules, and links are not compared.
- More than 20,000 files: no comparison, and the receipt says that.
- Files over 512 KB and files that are not UTF-8 text are listed without lines, and then there is no undo. The log takes about 1 MB of text and 100 files per turn.
- Commands, tokens, and cost of a CLI are still not shown.

### Alternatives

- **Read the tool events that the CLIs print.** Each has its own format, which changes between versions, and a shell command that writes a file does not show up as an edit.
- **A file watcher.** It misses events under load, and it does not know the text from before.
- **A git commit or worktree per turn.** It needs a repository, and it changes the one you have.

### Cost

Measured on one Windows PC: about 30 ms before and after a turn in this repository, and about 90 ms with 10,000 files. The first turn after a start takes longer (90 and 160 ms), because it reads every file.

### Confirmation

`packages/core/src/disk.test.ts` undoes 400 random edits byte for byte. `packages/workspace-fs/src/folder-watch.test.ts` covers real folders with and without git. `apps/web/src/cli-receipt.test.ts` has a CLI that claims one file and changes another. `apps/demo/src/office.e2e.ts` checks the page in a browser.
