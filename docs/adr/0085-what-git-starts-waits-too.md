---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# What Git starts waits for your OK too

## Context and Problem Statement

Nothing in a project runs before you agree to a list (0078). We looked for what is not on it, and found Git. A hook, a filter, or the setting `core.fsmonitor` in the folder `.git` names a program, and Git starts it by itself, some at a plain `git status`. That is the first thing that most people on the team do, and the question for it looks harmless. We tried six ways to put such a program into a folder, and all six worked.

`git clone` never brings any of this. A folder from a zip can, and so can one from a stick or a shared drive.

## Decision Outcome

Qualifies 0078.

1. The first time that Crew sees a folder, the list has a line with all that Git would start by itself there. Nobody works before you agree.
2. Git reads its own settings for this, so the line cannot differ from what Git does. Only the settings of the folder count, and not yours.
3. Later changes do not ask again. They come from a command that was allowed, as when `npm install` sets up the hooks of a project.

### Alternatives

- **Turn hooks and filters off for the people.** The checks that a team runs at each commit would be gone without a word.
- **Ask at each change.** Many projects set up their hooks with the first `npm install`. Every one of them would stop in the middle of a job, after the code had already run.
- **Read `.git/config` ourselves.** A file that we read in one way and Git in another would be a way around the list.

### Limits

- A repository deeper in the project is not looked at.
- Git LFS and tools for checks at a commit put hooks into your own projects as well. Crew asks for those once.

### Confirmation

`git-programs.test.ts` has each way in, and a person who runs `git status` in such a folder before and after the OK.
