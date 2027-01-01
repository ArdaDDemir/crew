---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A turn can be undone from its receipt

## Context and Problem Statement

A receipt shows what a turn changed ([ADR-0065](0065-turn-receipts.md)). When the change is wrong, the human had to ask the bot to repair it, or find the lines by hand. The log already holds every patch: path, old text, and new text.

## Decision Outcome

**Undo** on a receipt takes the patches of that turn back off the files, newest first.

1. `planUndo` in `packages/core/src/undo.ts` is pure. It gets the patches and a reader, and returns the text for each file. The host writes it.
2. **All or nothing.** If one file changed in a way that hides the patch, nothing is written and the reply names the file. Edits elsewhere in the same file stay.
3. A file that the turn created is deleted, but only while it still has the text the turn gave it.
4. `apply_patch` reports the 80 characters on each side of a patch. They are stored as `place` on `tool.completed`. Without them, deleted text has no position, and a short new text can match the wrong spot.
5. The log stays append-only. Undo adds `turn.undone`. The receipt stays and is shown as undone.
6. The bot reads the undo in its history, so it does not build on work that is gone.
7. Paths from the log are checked again: inside the project, and never a denied path such as `.env`.
8. Only the owner can undo. An invited person cannot.

Commands are not undone. The question before the undo says so. CLI people have no receipt, so they have no undo. There is no redo. The patch stays visible under Files.

### Alternatives

- **Git stash or a commit per turn.** It needs a repository, and it mixes in the human's edits and other bots at work.
- **A copy of each file before a turn.** Putting the copy back would also remove later edits, and project files would pile up in `.crew`.

### Confirmation

`packages/core/src/undo.test.ts` covers the plan. `apps/web/src/undo.test.ts` covers the disk, the log, and denied paths. `apps/demo/src/office.e2e.ts` presses the button in a browser.
