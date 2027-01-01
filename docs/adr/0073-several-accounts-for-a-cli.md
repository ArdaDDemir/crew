---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# A CLI can have several accounts, and API keys

## Context and Problem Statement

A person can work with Claude Code, Codex, Grok, or OpenCode ([ADR-0035](0035-remaining-harness-spawn.md)). All of them used the one login of the computer. Someone with a work and a private subscription, or with an API key for one project, could not say who pays for which person.

## Decision Outcome

An account is **a folder that the CLI itself fills**, and for some accounts an API key.

1. Crew sets the variable that moves the CLI's own folder: `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GROK_HOME`, `XDG_DATA_HOME` (OpenCode). Folders are in `~/.crew/accounts/<cli>/<id>`.
2. **Signing in is the CLI's own command** in its own terminal window. Crew does not see, copy, or read a login. To know if someone is signed in it asks the CLI, or checks that the file exists. Anthropic asks for exactly this: [sign-in must complete through its own flow](https://code.claude.com/docs/en/legal-and-compliance), and others may not collect or store the tokens. For the same reason a Claude sign-in token is refused as an API key.
3. Keys are in `~/.crew/accounts.json`, like the OpenRouter key in `config.json`: plain text, readable only by the user where the system supports it. The server takes keys and never returns them, only their ends.
4. Variables that would win over the account are taken out of the environment of the CLI. A key that is set on the computer must not pay for an account that signs in.
5. Each CLI has a default account. A person can have another one (`harnessAccount` in `bot.json`). "This computer" is the login from before, with an unchanged environment.
6. **Crew never changes accounts by itself.** When an account is at its limit or is gone, the turn ends with an error that names it. Another account would mean another bill, and going around the limits of a plan is not what a plan is for.

### Consequences

- Settings, history, and plugins of a CLI are separate for each account too.
- A key is in the environment of the CLI, so commands that the CLI runs could read it. Claude Code is told to hide it (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`). The others have no such switch that we use.
- On macOS and Linux **Sign in** copies the command instead of opening a terminal.

### Alternatives

- **Copy the login files of each account into place.** Several tools do. It means handling tokens, and two people could not work at the same time.
- **Our own sign-in.** Not allowed, and not ours to build.

### Confirmation

`account.test.ts`, `accounts.test.ts`, `accounts-api.test.ts`, and a browser test. By hand, with empty accounts and wrong keys against the real CLIs (Claude Code 2.1.358, Codex 0.169.0, OpenCode 1.18.30): each one reported the missing login or the wrong key of the right account. Grok 1.0.40 found the folder, but answered a wrong key with "Not signed in", so its keys are not confirmed.
