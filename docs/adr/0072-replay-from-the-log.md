---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A job can be watched again from the log

## Context and Problem Statement

The log keeps every step of a run, but the room shows only the result. What happened in which order, who waited, and who worked at the same time was visible once, live. [ADR-0063](0063-canvas-floor-game-scene.md) gave us a floor that acts work out. It had nothing to act out afterwards.

## Decision Outcome

**Replay** plays one job of a room: a message of yours and everything it set off. Arrows go to the jobs before and after.

1. It reads the log and nothing else. No model, no tool, no write. The server gets only `GET /api/thread` with `replay=1`, which adds when turns began and ended and how questions were answered.
2. It feeds the same functions as a live run, so the thread and the floor look the same. There is no second renderer.
3. Time is not real. Each step stays long enough to read, and a real wait adds at most 1.2 seconds. The player says how long the work really took. `replay-plan.js` decides this and is pure.
4. Receipts in a replay have no **Undo**. Error messages have no **Retry**.
5. The player takes the place of the message box. Opening a room ends the replay, and so does a new message in that room.
6. A replay does not start while someone works, because both would write to the same open turns.

### Alternatives

- **Record the screen.** Large files, and nothing to click.
- **Play in real time.** Most of a run is waiting for a model.

### Confirmation

`replay-plan.test.ts` covers jobs and timing. `office.e2e.ts` watches the floor move, seeks to the end, and checks that no request other than GET leaves the page.
