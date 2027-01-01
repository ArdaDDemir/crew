---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# Every permission ask has an id

## Context and Problem Statement

People in a channel work in parallel, but a run had one slot for a pending permission. When two people asked at once, the second ask replaced the first. Two things went wrong:

- The first person waited forever, and so did the run.
- An answer went to whichever ask came last. Clicking **Allow** on one card could approve a different tool call. The Discord buttons (`ADR-0052`) had the same fault.

## Decision Outcome

Qualifies `ADR-0018`, `ADR-0052`.

1. A run keeps its pending asks in a map, keyed by a random id.
2. The `ask` stream row carries `id`. `POST /api/permission` takes `{ id, decision }`. An unknown or answered id is an error and approves nothing.
3. **Always** remembers the tool and arguments of the ask itself. The client no longer sends them.
4. Discord button ids are `crew:<decision>:<askId>`. A late click says that the request is no longer waiting.
5. Stop denies every pending ask.

### Alternatives

- **One ask at a time, in a queue.** It avoids ids, but a late click could still answer the wrong ask.

### Confirmation

`apps/demo/src/demo.test.ts` has two people wait at once, then denies one and allows the other in the opposite order, and checks which file was written.
