---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A program comes from your PATH, not from the project

## Context and Problem Statement

Windows looks for a program in the current folder first, and then in PATH. Crew starts programs with the project as the current folder. So we put a `git.exe` and an `npx.cmd` into a project, and they ran in place of the real ones:

- when Crew asked Git what a turn had changed,
- when an MCP server that you agreed to starts with `npx`,
- in every command with `git` in it.

In the list for your OK (0078) and on the card of a question you read the name that you know.

The search for the CLIs had a hole of its own, also on Linux. It took a file `claude` from the folder in which Crew was started. Without the variable `APPDATA`, it looked in a folder `npm` there.

The browser tools load the package `playwright`, which is not inside Crew.exe. By its name alone, a compiled Bun program looks for it in the folder it was started in, and above. So the `node_modules/playwright` of a project ran inside the engine with the first page that a person opened.

## Decision Outcome

Qualifies 0035, 0036, 0054, 0078.

1. At the start, Crew sets `NoDefaultCurrentDirectoryInExePath` for itself and for all that it starts. Windows then leaves the current folder out.
2. Crew looks for a CLI in PATH and in the folders where the installers put it. A path that you typed in Settings is used as it is.
3. The browser package comes from Crew's source or from `~/.crew/browser`, by its full path. For Crew.exe you install it there once.

### Consequences

- In a command on Windows, a script of the project needs `.\` in front, as in PowerShell. The card then shows where it comes from. The tool tells this to the model.
- An MCP server that is a script of the project needs `./` in front in `mcp.json`. On Windows both slashes work there.
- Crew.exe does not use a `playwright` that the project has. The error of the tool says what to run, and where.

### Alternatives

- **Find the full path of each program before the start.** This helps for what Crew starts itself, and not for a command in a shell.
- **Run commands with PowerShell.** It leaves the current folder out, but every command would have to be written in another way.

### Limits

- A script of the project can start what it wants. `npm test` runs what `package.json` says. You allow that with the command.
- If your PATH has a relative folder in it, Crew uses that too.

### Confirmation

`secrets.test.ts` puts both files into a project, on Windows. Some terminals set the variable for their programs, so the test removes it first. `providers.test.ts` has the search for the CLIs. `build-desktop.test.ts` compiles the browser tool with the flags of the engine, and starts it in a project that brings its own `playwright`.
