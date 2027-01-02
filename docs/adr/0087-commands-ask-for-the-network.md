---
status: accepted
date: 2027-01-02
decision-makers: Arda
---

# Commands ask for the network, and Linux has the sandbox

## Context and Problem Statement

A command on Windows writes only in the project (0086). It could still read a file and send it away, and nobody saw that it used the network. Linux had no sandbox at all.

## Considered Options

For Linux:

1. **bubblewrap**, which Flatpak uses. It gives a command its own view of the disk and the network, and needs no rights.
2. **Landlock**, a part of the kernel. Nothing to install, but it cannot hide a folder inside one that is open, and closes only TCP.

For the network on Windows:

3. **A proxy that says no**, set in the environment of the command.
4. **A firewall rule for a second user.** No program gets past it. An administrator has to set it up once.
5. **AppContainer.** It closes the network without an administrator, but reads only what was opened for it (0086).

## Decision Outcome

Options 1 and 3. Qualifies 0050 and 0086.

1. A command has no network. With `network: true` it has, and that asks you in every mode but `full-access`. It stays in the sandbox.
2. Always for a command does not count for the same command with the network.
3. On Linux, no program gets past this. Programs on your own computer are out of reach too, such as a database on `localhost`. A server that the command starts itself works.
4. On Windows, the proxy stops what asks it: npm, Git, curl, pip, Bun, and Node. **It is not a wall.** PowerShell does not ask it, and a program that means harm will not either. `localhost` stays open.
5. On Linux, the rules of 0086 for files hold as well. In addition, a command cannot read the folders and files with keys in your home folder, such as `.ssh`, or reach Docker and the desktop. Under WSL it cannot start Windows programs.
6. In a worktree, `.git` is a file. It cannot be changed, on both systems.
7. A Linux without a working bubblewrap, and macOS, run commands as before. Crew says so when it starts.

### Consequences

- `npm install`, `git push`, and `pip install` ask, once if you answer Always.
- On Linux a command takes about 0.01 seconds longer. On Windows there is no difference.
- `git push` over SSH needs your key, so on Linux it has to run outside the sandbox.

### Limits

- With your yes, a command can send what it reads to any address.
- On Linux, a command with the network can also reach programs that listen on an abstract socket, such as X11.
- Ubuntu 24.04 forbids bubblewrap to work until an administrator allows it.

### Confirmation

`sandbox.test.ts` runs real commands on both systems. CI fails if a system there has no sandbox. By hand: npm, Git, curl, pip, Bun, Node, and PowerShell on Windows, and on Linux a clone of Crew with install, tests, and a commit.
