# Crew

[![test](https://github.com/ArdaDDemir/crew/actions/workflows/test.yml/badge.svg)](https://github.com/ArdaDDemir/crew/actions/workflows/test.yml)
[![release](https://img.shields.io/github/v/release/ArdaDDemir/crew)](https://github.com/ArdaDDemir/crew/releases/latest)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A local office for a team of AI agents. You create people and channels. `@coder` wakes that person and everyone else waits. They work with real tools in your project folder, then report back in the channel.

![A channel where the lead splits a job between a designer and a coder](docs/assets/hero.png)

## Try it without an API key

Needs [Bun](https://bun.sh) 1.4+.

```sh
git clone https://github.com/ArdaDDemir/crew.git
cd crew
bun install
bun run demo
```

Open the printed link, go to `#landing`, and send `Ship the pricing section. Two plans, keep the copy short.` Only the model is scripted. Routing, permissions, file writes, and the event log are the real code.

With a real model, open the link that this prints, and paste an [OpenRouter](https://openrouter.ai) key under Settings → Providers:

```sh
bun run ui
```

On Windows you can also [download the installer](https://github.com/ArdaDDemir/crew/releases/latest).

## How it works

```mermaid
flowchart LR
  web[Web UI] --> core
  desktop[Crew.exe<br/>Tauri] --> web
  cli[CLI] --> core
  discord[Discord] --> web
  core[packages/core<br/>routing, turns, permissions, prompts]
  core -- Provider --> models[OpenRouter, Claude,<br/>Codex, Grok, OpenCode]
  core -- EventStore --> log[(JSONL log)]
  core -- Workspace --> disk[(.crew/ files)]
  core -- Tool --> tools[read, patch, shell,<br/>browser, MCP]
```

`packages/core` makes no network calls and has no UI. Models, storage, and tools are ports, so the tests run the whole engine against a scripted provider.

| Problem | Decision |
|---|---|
| Agents that wake each other can loop forever | A mention is the only way to wake someone, and each person gets [one turn per message](docs/adr/0013-one-turn-per-bot-per-say.md). Later mentions are held and shown to you. |
| Agents can run shell on your machine | [Four permission modes](docs/wiki/Permissions.md), plus denials that no mode can lift for `.env` and `.ssh`. |
| Any web page and any program can reach a server on localhost | [Foreign origins are refused](docs/adr/0064-loopback-rejects-foreign-origins.md), and every request needs [a key made at each start](docs/adr/0077-the-office-needs-a-key.md). An agent with `curl` has neither. |
| One bad package in the build could sign an update for everyone | The compiler [never sees that key](docs/adr/0084-packages-and-updates-are-checked.md), new versions wait for a week, and CI asks for known holes. |
| A project folder can come from someone else, with programs and addresses in its settings | [Nothing in it runs before you agree](docs/adr/0078-a-project-waits-for-its-owner.md) to the list, and a line that is added or changed asks again. |
| An agent can say it changed a file when it did not | The engine builds [a receipt](docs/adr/0065-turn-receipts.md) from the tool calls, or from the disk if a CLI did the work, and shows it under the reply. The model cannot edit it. |
| You can tell one person something in private that the room does not know | Their reply says [that there was a private message](docs/adr/0075-a-room-learns-of-a-private-message.md). Its text stays private. |
| You need to know what happened last week | Every message, tool call, and permission answer is appended to a [JSONL log](docs/specs/session-jsonl.md) that is never rewritten. |
| Long threads outgrow the context window | [Three layers of compaction](docs/adr/0028-compact-layers.md). None of them edits the log. |

The rest are in the [decision records](docs/adr/README.md).

## What is in it

- Channels, direct messages between people, and split panes
- A model, personality, standing orders, and [`SKILL.md`](docs/specs/skills.md) skills for each person
- OpenRouter or any OpenAI-compatible API, or the Claude, Codex, Grok, and OpenCode CLIs you already have, with several accounts or API keys for each
- MCP servers over stdio or HTTP
- An isolated browser the agents can use
- A receipt under each reply: files changed, lines added and removed, commands run
- Undo on a receipt: the files of that turn go back, and your later edits stay
- Tokens and cost on the receipt, as the provider reports them
- A Windows notification when someone needs your permission
- An isometric office floor, drawn on canvas, where people type while they work. The light follows your clock
- Replay: watch a finished job again on the floor, from the log
- A Windows app with signed updates, and an optional Discord adapter

![The same office at night, lit by its lamps, while the designer and the coder work](docs/assets/night.png)

## Code map

| Path | What |
|---|---|
| [`packages/core`](packages/core/src) | The engine. Start with [`dispatch.ts`](packages/core/src/dispatch.ts) and [`turn.ts`](packages/core/src/turn.ts) |
| [`packages/*`](packages) | Adapters: providers, JSONL store, workspace files, native tools |
| [`apps/web`](apps/web) | HTTP server and the browser UI |
| [`apps/desktop`](apps/desktop) | Tauri window around the web UI |
| [`apps/cli`](apps/cli), [`apps/discord`](apps/discord), [`apps/demo`](apps/demo) | Other ways in |

```sh
bun run check         # strict typecheck + tests
bun run test:browser  # the demo in a real Chrome
bun run desktop       # the Windows app from source, needs Rust
```

## Limits

- One machine and one owner. The server binds to `127.0.0.1` only.
- On Windows and Linux, commands run in a [sandbox](docs/adr/0086-commands-run-in-a-sandbox.md): they write only in the project, and [ask before they use the network](docs/adr/0087-commands-ask-for-the-network.md). On Windows a program that means harm can get past the second part. macOS has no sandbox yet. [What protects you, and what does not](SECURITY.md).
- Installers are Windows only. The web UI runs wherever Bun does.
- People on a CLI get a receipt from [comparing the folder](docs/adr/0074-cli-receipts-from-the-disk.md) before and after. It has no commands or cost, and it cannot tell your own edits during the turn from theirs.
- The browser UI is plain JavaScript modules, without a framework or a build step.

## Credits

The office idea comes from [Grok Bot](https://x.ai/bot), and the permission modes and provider settings from [T3 Code](https://github.com/pingdotgg/t3code). Crew is not a fork of either.

[Docs](docs/README.md) · [Roadmap](docs/roadmap.md) · [Wiki](docs/wiki/Home.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · MIT
