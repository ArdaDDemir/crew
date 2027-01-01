---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# Only you say yes

## Context and Problem Statement

Crew asks before something happens on your computer. We looked at who may answer, and at what they can read before they do:

- A job from an invited person ran in the mode of the room. In `auto-accept`, the default, they could have people run any command on your computer, and nobody asked you.
- On Discord, whoever wrote last in the channel could press Allow, also someone that the office does not know.
- The question on Discord ended after 80 characters, and the one in the terminal after 200. Nothing said that there was more.
- Characters that turn text around, and codes that a terminal obeys, could change what you read in a question.
- Crew knew only one job. When you and an invited person had one each, Stop could end the wrong one. When one ended, the questions of the other were answered with no.

## Decision Outcome

Qualifies 0047, 0052, 0055, 0066.

1. A job from an invited person is `supervised` in every room and in their private chats. Their page shows that mode. What you have set to Always stays allowed.
2. The question goes to you, and says whose job it is.
3. On Discord only your own account may allow: the one that `discord.json` maps to `human`. The other people of the office may say no. The list that a project waits with (0078) names every account that counts as you.
4. A question shows all that the tool gets, on the page, in the terminal, and on Discord. What does not fit into a message on Discord can only be denied there. A character that could hide something appears as its number.
5. Each job has a state of its own. An invited person stops their own jobs, and you stop all.

### Alternatives

- **A mode for invited people in each room.** One more setting to get right, and a wrong one is a shell on your computer.
- **Ask only once for each job.** What comes after the first yes can be something else. Always is there for what repeats.
- **A room in which an invited person wrote is supervised for you too.** That would be safer, see the first limit. It would also change a mode that you picked yourself, without a word. So we say it here and in the wiki.

### Limits

- What an invited person wrote stays in the room. People read it in your next job there, and that job has the mode of the room. Set a room that you share to `supervised`.
- An invited person can have every file of the project read to them, except the ones that nobody may read.
- Their jobs cost money on your key, and there is no limit.
- Claude Code and the other CLIs cannot ask you. A job from an invited person goes to OpenRouter instead, also for people who work with a CLI.

### Confirmation

`guest-jobs.test.ts` has the modes, the questions, and two jobs at once. `ask-text.test.ts`, `ask.test.ts`, and `run.test.ts` have what a question shows, `attach.test.ts` who may answer it on Discord. A browser test does a job for an invited person.
