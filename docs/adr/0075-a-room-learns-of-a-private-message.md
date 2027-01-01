---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A room learns that there was a private message

Qualifies [ADR-0016](0016-latest-human-wins.md).

## Context and Problem Statement

You tell Coder "use red" in a DM, then tell the room "use blue". Coder knows both. Designer and everyone else in the room know one. The prompt asks Coder to mention the conflict, but nothing checks that they do.

## Decision Outcome

The engine says that a private message exists. It does not judge if the two disagree: that needs a model, and a model can be wrong or leak the text.

1. Before a turn in a room, the engine looks for a post of the same human in a DM with that bot, newer than the last time the bot began a job in that room.
2. If there is one, `turn.receipt` gets `privateMessage: true`. The page shows one line under the reply. Nothing from the message is in the room's log: no text, no time, no thread id.
3. The other bots read the same fact in their history, with the advice to ask if it matters.
4. Each private message is mentioned once per room.

The line also appears if the message was about something else. That is the price of not reading it. Someone you invite can see that there was a private message. They cannot see who wrote it or what it said.

### Alternatives

- **Ask the bot to say it.** That is what the prompt does already. It stays, and it can explain the conflict. It is not proof.
- **Compare the two messages with a model.** It costs a call per turn and sends private text to one more place.

### Confirmation

`packages/core/src/private-note.test.ts` has both messages and checks that the room's log does not contain the private one. `apps/demo/src/office.e2e.ts` checks the line in a browser.
