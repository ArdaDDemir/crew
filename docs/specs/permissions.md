# Permission modes

## Before anyone works

The files of a project can turn things on: programs (`mcp.json`, `providers.json`, and hooks or plugins that Claude Code and OpenCode find), addresses (`baseUrl`, `apiKey`, MCP URLs), modes other than `supervised`, Always rules, the reviewer model, invites, Discord, people. While one of them waits for the owner's OK, nobody works and none of it starts (`ADR-0078`). The OK is for each line by its content, kept in `~/.crew/trust/`. A change made in the office or with `crew` needs no OK. A change made any other way does, also during a run.

One line is for what Git starts by itself: hooks, and commands in the settings of the folder (`git-programs.ts`, `ADR-0085`). It counts only in a folder that is new to Crew.

Mode is stored on the channel or DM. The CLI composer can change it for the current thread.

## Modes

| id | Label | Workspace file write (`apply_patch` under cwd) | `shell` and writes outside cwd |
|---|---|---|---|
| `supervised` | Supervised | ask | ask |
| `auto-accept` | Auto-accept | allow, see below | `shell` allow, other files ask |
| `auto` | Auto (reviewer) | reviewer model; unsure → ask | reviewer model; unsure → ask |
| `full-access` | Full access | allow | `shell` allow, other files ask |

Default for a new channel or DM: the workspace `defaultPermissionMode` (Settings → General **New room mode**), else `auto-accept`. Existing rooms keep the mode on their channel/DM sheet.

A note that a person sends from a room with `dm_send` is answered in the stricter of the room's mode and the chat's. A chat without a mode of its own has the default mode, but not `full-access`. `channel_create` gives the new room the mode of the room it was made in, and at most `auto-accept` (`ADR-0079`).

## The real file

`read`, `list_dir`, and `apply_patch` decide by the file that is really opened: links, junctions, and short names (`ENV~1`) are followed first (`realPlace`, `ADR-0079`). The card, the Always rule, and the access use that path. In the project it is relative. An absolute path on a card is a file outside this project, and asks in every mode. A path on another computer (`\\server\share`) is not looked at before the answer.

## Invited people

A job from an invited person, in the office or on Discord, is `supervised` in every room and in their private chats (`GUEST_MODE`, `ADR-0082`). An Always rule still counts. People who work with a CLI do such a job through OpenRouter, because a CLI cannot ask. Only the owner can allow or say Always. Someone who sees the question may deny it.

## Hard denials (all modes)

- `.env`, `.env.*`, SSH keys, and files with passwords (`.git-credentials`, `.netrc`, `.pgpass`, `*.pfx`, …)
- everything in `.ssh`, `.aws`, `.azure`, `.gnupg`, `.kube`
- everything in `.crew/` except Markdown
- a second stream of a file on Windows (`name:stream`)

## Asked in auto-accept

- `apply_patch` on `.git/`, `.github/workflows/`, `.husky/`, `.vscode/`, `.idea/`, `.claude/`, `.cursor/`, `.opencode/`, `.codex/`, `.grok/`, `.mcp.json`, `opencode.json`, and the Markdown in `.crew/`
- `shell` with `.crew` or `crew trust` in the command. Only a hint: a command can write these names in other ways. A changed setting then waits for the owner (`ADR-0078`).

`supervised` and `auto` also ask before `bot_create`, `channel_create`, `self_update`, and `skill_acquire`.

## Ask flow

Tool executor does not read stdin.

A question shows all that the tool gets: the card on the page, the terminal, and Discord (`askText`, `visibleArgs` in `packages/core/src/ask-text.ts`, `ADR-0082`). Control and format characters appear as their number. Discord has room for 1700 characters. A longer question has only Deny there.

1. Policy says ask → emit `permission.asked`
2. Driving adapter (CLI, web, or Discord) collects yes / no / always
3. `permission.resolved`
4. Continue or skip with a tool error result to the model

Always is **per-project**, not per-bot: `.crew/permissions.json` (`ADR-0018`). `apply_patch` is remembered by `path` and `shell` by `command`. Any other tool is remembered by all of its arguments (`ADR-0068`). A matching later ask is allowed with no prompt and no `type:"ask"` stream row. It does not switch the channel to `full-access`.

MCP tools (`mcp_<server>_<tool>`, plus `mcp_<server>_resources_*` / `_prompts_*` when advertised, `ADR-0036` / `ADR-0038`) are `ToolKind` `mcp` (`ADR-0044`): supervised and auto-accept **ask**; full-access allows. Unknown other tools still map to `shell`. Harness CLI turns do not use this card (the CLI auto-approves).

Browser tools (`browser_open`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_screenshot`, `ADR-0050`) are `ToolKind` `browser`: supervised and auto-accept **ask**; full-access allows. Isolated profile `~/.crew/browser/<project>/` (`ADR-0080`). Hard-denied URLs (every mode, reviewer skipped): everything but `http` and `https`, and `.env` paths. Not the operator's live mouse. `playwright` is a `packages/tools-native` dependency (`ADR-0054`). Crew.exe has neither the package nor Chromium: it takes the package from `~/.crew/browser/node_modules`, and never from the project (`ADR-0083`). If one of both is missing, the tool fails with `browser unavailable` and says what to run, and where. Unit tests use `MemoryBrowser` and skip the browser download.

Hard-denied shell (every mode, reviewer skipped): command mentions `.env` or `.ssh`, `rm -rf /`, `irm`, or `curl | iex`.

## Programs

A name without a folder, in a command, in `mcp.json`, or for a CLI, means a program from PATH and never one from the project (`ownEnv`, `whichBinary`, `ADR-0083`). A script of the project needs `./` or `.\` in front.

## Sandbox

`shell` runs in `commandSandbox` in every mode but `full-access` (`ADR-0086`, `ADR-0087`). `sandbox-rules.ts` says what both systems keep: `keptIn` stays read-only, `closedIn` cannot be read, and neither can `~/.crew`.

| | Windows | Linux |
|---|---|---|
| How | low integrity level, `sandbox.ts` and `win-sandbox.ts` | bubblewrap, `linux-sandbox.ts` |
| Writable | the project, `AppData/LocalLow/Crew/<project>` | the project, `/tmp` (kept in `~/.cache/crew/<project>`) |
| Network | a proxy that answers 403, `network-off.ts` | none |
| Also closed | | keys in the home folder (`KEYS`), `/run` |
| If it cannot start | the tool fails | no sandbox, and a line at the start |

`network: true` opens the network, `outside: true` leaves the sandbox. For both, `supervised` and `auto-accept` ask, and `auto` asks the reviewer. An Always rule for a command has both in its key.

On Windows the labels are set by a process of their own, started as `--crew-sandbox`. `~/.crew/sandbox/` notes which project is open to commands, so the next start can close it.

## Secrets

Crew takes `OPENROUTER_API_KEY`, `CREW_API_KEY`, `DISCORD_BOT_TOKEN` (or the variable that `discord.json` names) out of its environment at the start, so commands, MCP servers, and CLIs do not get them. OpenCode and Codex get `OPENROUTER_API_KEY` back (`cliEnv`, `ADR-0080`).

`secretsAt` lists the secrets that Crew knows. From named variables (environment, `mcp.json`, `.env*` in the project) it takes values whose name ends in, or has before a `_` or `-`, one of `KEY TOKEN SECRET PASS PASSWORD PASSPHRASE CREDENTIAL AUTHORIZATION COOKIE WEBHOOK PAT`, and addresses with a password. A secret has at least 12 characters with a letter and a digit, and is not the path of a file. In tool outputs, tool errors, and the text of a CLI each becomes `[hidden by Crew]`. After that, a call with those words in its arguments is refused for the rest of the run.

Settings → Permissions:

- List Always rules from disk.
- **Add:** tool `apply_patch` \| `shell` + path or command. `POST /api/permissions` writes the same `{ tool, key }` shape `rememberAlways` uses.
- Per-row Remove: `DELETE /api/permissions?tool=&key=`.
- Clear all: `DELETE /api/permissions` with no query.
- **Reviewer model** stored as `reviewerModel` in project `config.json`.

## Auto reviewer

If `reviewerModel` is empty, `auto` **falls back to `supervised`**. It must not fall back to `full-access`. When set, `auto` one-shots that model. First token must be `ALLOW` / `DENY` / `ASK` (`YES` and empty → human card, `ADR-0044`). `permission.resolved` includes `reviewer: true` when the model settled it (`ADR-0042`).
