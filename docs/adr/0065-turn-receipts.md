---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The engine writes a receipt for every turn

## Context and Problem Statement

A bot ends its turn with an account: "I patched `index.html` and the tests pass." That sentence comes from the model. Sometimes no file was written and no test ran. The evidence was in the log, in `tool.requested` and `tool.completed`, but the reader had to open the Files list and work out which turn did what.

## Decision Outcome

The engine derives a receipt from the tool runs of the turn and appends it as `turn.receipt`, just before `bot.turn.completed`.

1. `buildTurnReceipt` in `packages/core/src/receipt.ts` is a pure function of `{ name, args, output }[]`. It never reads the account.
2. **Files** come from `apply_patch` calls that succeeded, with lines added and removed. A refused or failed patch is listed under `failed`, never as a file.
3. **Commands** are all `shell` calls, with success or failure and the end of the output. We do not guess which ones are tests.
4. The receipt is its own event. The account text stays exactly what the bot wrote, even when the two disagree.
5. The system prompt tells the bot that the receipt is posted and that it must not contradict it.
6. **Harness turns get no receipt.** Claude, Codex, Grok, and OpenCode run their own tools, so the engine cannot vouch for them. `Provider.runsOwnTools` marks them. An empty receipt there would claim that nothing changed.

Files changed by a `shell` command do not appear under files. The command does.

### Alternatives

- **`git diff` after the turn.** It includes the human's own edits and other bots working at the same time, and it needs a repository.
- **A second model that checks the account.** It costs a call and can be wrong in the same way.
- **Append the receipt to the account.** The bot would appear to have said something it did not.

### Confirmation

`packages/core/src/receipt.test.ts` covers a bot that claims a patch it never made. `apps/demo/src/demo.test.ts` checks the receipts live and on replay.
