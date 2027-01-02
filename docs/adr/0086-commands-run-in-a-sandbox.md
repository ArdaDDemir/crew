---
status: accepted
date: 2027-01-02
decision-makers: Arda
---

# Commands run in a sandbox

## Context and Problem Statement

In `auto-accept`, the default, a command runs without a question, and it ran as you. One wrong `del`, or one package with a bad install script, could change every file that you can change, and read Crew's API key. The checks for file tools (0079) do not reach into a command.

Most people use Crew on Windows, often without administrator rights. So the sandbox has to work there, with what Windows brings.

## Considered Options

We tried the first two with Git, Node, npm, Bun, Python, and PowerShell.

1. **The low integrity level.** Windows refuses every write of a low process to a file at a higher level.
2. **A write-restricted token.** Node could not read what its own child processes print (`spawnSync EPERM`), so most test runners and build tools fail.
3. **AppContainer.** It also blocks the network. But it can read only what was opened for it, and that is not where people install their tools.
4. **A user of its own.** The strongest, and the only one that can close the network. It needs an administrator once.

## Decision Outcome

Option 1. Qualifies 0050, 0079, 0080.

1. A command runs at the low level. It can write in the project and in a temporary folder of its own.
2. It cannot read `~/.crew`, and not the keys, settings, and logs in the project's `.crew`.
3. It cannot change or replace what starts a program later, outside the sandbox: `.git/hooks`, `.git/config`, `.vscode`, and the others of `apply_patch`, if they exist.
4. With `outside: true` a command runs as before, and that asks you in every mode but `full-access`. Always for a command does not count for the same command outside.
5. If Windows cannot set up the sandbox, the command does not run.
6. When a command ends, all that it started ends too.

The project has the low level only while people work: Windows also runs your own programs at the low level if their file has it. Crew raises it again 20 seconds after the last command, and when it ends. If it was ended from outside, the next start does it.

### Consequences

- Git Bash does not start in the sandbox. Neither do Git hooks that are scripts, so a commit in a project with Husky asks.
- `bun install` in a workspace links to folders that do not exist yet, which Windows forbids there. Crew does not start it, because half an install breaks `node_modules`.
- `git remote add` and `git push -u` write `.git/config`, and ask. Tools with a cache in your home folder, such as Cargo, ask when they download.
- A command takes about 0.1 seconds longer. Labels for 50,000 files take about 7 seconds before the first command.

### Limits

- The network is open, and a command can read your other files. So it can still send them away.
- `package.json` and the source are in the project. What a command writes there runs when you start it.
- Package managers can link a file in `node_modules` to their cache. A command can change it in both places.
- MCP servers and the CLIs of others do not run in it.
- Linux and macOS have no sandbox yet.

### Confirmation

`sandbox.test.ts` runs real commands on Windows: in the project, beside it, against the keys and the hooks, past the time limit, and with a Crew that is ended from outside.
