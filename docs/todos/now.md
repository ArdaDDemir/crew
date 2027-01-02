# What is in, by release

Date: 2027-01-01  
What comes next is in [`docs/roadmap.md`](../roadmap.md). Law: `AGENTS.md` + `docs/adr/`. This file is a snapshot, not a second spec.

Current release: **0.21.0** (see `CHANGELOG.md` `[0.21.0]`: commands ask for the network, and Linux has the sandbox). Before it, in 0.20: commands run in a sandbox on Windows. In 0.19: security, from the folder you open to the update you install. In 0.18: day and night on the floor, new characters, and a line about private messages. In 0.17: receipts for people on a CLI. In 0.16: several accounts for a CLI, replay, faces. In 0.13: turn receipts, permission ids, origin guard, new look, installers that contain the engine. In 0.12: the canvas floor game (warm meeting room, walk / DM / doors / furniture), harness turn fixes, turn-stream heartbeat, reasoning effort, composer Stop/Queue, Welcome onboarding + tour, GitHub-native auto-update with a signed silent updater, and the occlusion/webview liveness fixes.

---

## Inspired by (detail)

Crew is a **local office**. We looked at two products and copied patterns, not their codebases as a fork.

### Grok Bot — [x.ai/bot](https://x.ai/bot) · [launch](https://x.ai/news/introducing-grok-bot)

xAI + Cursor. Closed product. We **looked at** the UX and wrote our own engine.

| Copied | Crew today | Left out |
|---|---|---|
| Named people | `.crew/bots/<id>/` + `SOUL.md` | Cloud computer / always-on VM |
| Group channels | `.crew/channels/<id>/` + `RULES.md` / `CONTEXT.md` | Their hosted app / iOS |
| `@` wake, others wait | mention router (`ADR-0013`, `ADR-0014`) | 50-routine catalog |
| Account after desk work | channel `message.posted` is the account, tools stay on the desk (`ADR-0012`) | Computer-use as the default hands |
| Need-human is a stop | no extra `@` to “wait together” | Come-back-when-laptop-is-off (that needs their cloud) |
| Bot↔bot + human DMs | JSONL DMs; human can read every DM | Slack/Gmail connectors |
| Skills | Agent Skills `SKILL.md` full body (`ADR-0021`) | Plugin marketplace |

Design sentence in `docs/superpowers/specs/2026-08-27-crew-runtime-design.md`: “A local Grok Bot.” Floor visor is not that sentence. Channel = project room is.

### T3 Code — [github.com/pingdotgg/t3code](https://github.com/pingdotgg/t3code) · [t3.codes](https://t3.codes)

Theo / pingdotgg. MIT. We **looked at** Settings, modes, picker — we did not vendor their repo.

| Copied | Crew today | Left out |
|---|---|---|
| Four permission modes | `supervised` \| `auto-accept` \| `auto` \| `full-access` (`ADR-0007`) | Electron control plane |
| Settings → Providers cards | OpenRouter + Claude / Codex / Grok / OpenCode (`ADR-0030`) | T3 plugin marketplace (`ADR-0036`) |
| One implementation picker | Person + Default (`ADR-0031`); Jobs = OpenRouter only (`ADR-0043`) | Cursor / Amp extra harnesses |
| Optional harness spawn | enabled Person turn spawns that CLI (`ADR-0034`, `ADR-0035`) | T3 as the product (wrapping CLIs is not our engine) |
| Auto-accept = workspace hands | file writes **and** workspace `shell`; `mcp_*` / `browser_*` ask (`ADR-0044`, `ADR-0050`) | Their mobile app / remote relay |

Window is Tauri 2 + WebView2 (`ADR-0032`), not Electron.

---

## In (0.9.0)

Human ids (`ADR-0047`). Loopback `crew serve` (`ADR-0048`). Discord adapter (`ADR-0049`–`0053`). Browser tools (`ADR-0050`). Invite chip / live shot / Discord queue / Playwright (`ADR-0054`). Guest cannot write the office (`ADR-0055`). 2.5D floor, walk, doors, furniture, looks (`ADR-0056`–`0060`). Human wins over soul/rules; identity history line; `dms show` unknown dm; patch excerpt; shell timeout line.

See `CHANGELOG.md` `[0.9.0]`.

## In (0.10.0 + 0.11.0)

Channel is a **project room**, not a chat toy. Harness turns and the office UI got a reliability + control pass (2026-08-31), then updates went GitHub-native (ADR-0062).

| Piece | What |
|---|---|
| Header `.room-brief` | First `CONTEXT.md` line, or **No About — bots will ask, not invent.** Click opens the channel sheet. |
| Empty inject | Empty RULES / CONTEXT / folders still emit `## Channel … (not set)` and "ask, do not invent." |
| Files | Workspace-relative hints. Absolute picks stripped. `..` / `.env` / `.ssh` dropped. Unique `/api/paths` match when the leaf is unique. |
| Cubicle grid | Desks left of glass, You in the aisle, working chatboxes. |
| Wiki Office | Rooms table: About / Rules / Files. |
| Harness turn fixes | OpenCode: brief is the first positional (array `--file` swallowed it), default model `opencode/big-pickle`, real stderr in empty-output exit errors, stderr drained. |
| Turn-stream heartbeat | `/api/say` pings every 5s + `idleTimeout: 255` — Bun's 10s idle timeout no longer cuts silent tool phases. |
| Reasoning effort | Per-person Default/minimal/low/medium/high/max. OpenRouter `reasoning_effort`; OpenCode `--variant`. |
| Composer one-button | Send → Stop while running; typing during a run queues the draft; queue auto-sends after the run. |
| Working chip | Pulsing dot + live status label until the first account/tool/error. |
| Welcome + tour | Empty workspace onboarding (channel + lead + teammate + mode) and a five-step intro tour; replay in Settings → About. |
| Auto-update | GitHub Releases feed default-on (opt-out in About), boot check 24h-throttled; Crew.exe silent signed updater; web office assisted install. |

See `CHANGELOG.md` `[0.10.0]` and `[0.11.0]`.

## In (0.8.0)

Held handoff (`ADR-0045`). Unknown `@` announced (`ADR-0046`). Inference-retry cannot claim unrun tools. History `[other bot, not you]`. DM pointer: last channel account may be stale.

See `CHANGELOG.md` `[0.8.0]`.

## In (0.7.0)

Honesty pack: fence `@`, `list_dir` skip, Jobs OpenRouter-only, forced empty account, harness tree-kill, MCP ask, conservative reviewer, shell lock, unread DM pointer, CLI `woke:` first, MCP `clientInfo.version` from `package.json`.

See `CHANGELOG.md` `[0.7.0]`.

## In (0.6.0)

`dist/latest.json` from `desktop:build`; relative download URLs (`ADR-0040`). `GET /api/health` has `version`. DM permission mode (`ADR-0041`). `auto` reviewerModel (`ADR-0042`). `crew mode <dmId>`.

See `CHANGELOG.md` `[0.6.0]`.

## In (0.5.0)

MCP **resources/prompts** as Crew tools (`ADR-0038`). `desktop:build` also tries a **MSI**. Opt-in About **Check for updates** + Crew.exe **tray** (`ADR-0039`).

See `CHANGELOG.md` `[0.5.0]`.

## In (0.4.0)

Office UI + Crew.exe, People accordion, drag-split, Providers picker, Jobs, harness spawn (Grok/Claude/Codex/OpenCode), MCP stdio **and HTTP**, `crew say`/`crew dm` same bind, T3-shaped harness permission map (`ADR-0037`), Windows NSIS attempt on `desktop:build`.

See `CHANGELOG.md` `[0.4.0]`.
