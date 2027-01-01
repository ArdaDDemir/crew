# Local web UI

Adapter: `apps/web`. Bun.serve on `127.0.0.1:7734` (`bun run ui`). Same `.crew` as `crew`. English copy. `ADR-0017`, `ADR-0020`, `ADR-0023`, `ADR-0024`, `ADR-0026`, `ADR-0027`, `ADR-0028`, `ADR-0029`, `ADR-0030`, `ADR-0031`, `ADR-0032`.

The browser never calls OpenRouter.

Sidecar / CLI flags (also `crew-server.exe` / `crew serve`): `--cwd <dir>` `--port <n>` `--public <dir>` `--hostname 127.0.0.1` `--cors <origin>`. Unknown dash flags throw. Hostname must be loopback (`ADR-0048`). Compiled public dir is next to the exe, not `import.meta.dir`. Stdout: `crew ui  http://127.0.0.1:<port>/#key=<key>` (`ADR-0077`). If `.crew/discord.json` and the bot token exist, also `crew discord  attached` (`ADR-0049`). Desktop window: `apps/desktop` (`bun run desktop`).

## HTTP

Routes live in `apps/web/src/routes/*`; `http.ts` handles auth, JSON, and errors once. A foreign `Host`, `Origin`, or cross-site request is 403 before routing (`ADR-0064`). A body that is not a JSON object is 400.

Every `/api` request needs `Authorization: Bearer` with the key of this start (the owner) or an invite (that person). Without one it is 401, and only `GET /api/health` is open (`ADR-0077`). A route is for the owner only, and 403 for invited people, unless it has `access: "guest"`: GET `bootstrap`, `compact-status`, `diff`, `floor`, `looks`, `paths`, `thread`, `watch`, `who`; POST `dm`, `dm/new`, `permission`, `say`, `stop`; PUT `looks`. Someone else's private chat is 403 for them too.

Every answer, also an error, has the headers of `guard.ts` (`ADR-0081`). The content security policy lets the page load only what the office serves: no script inside the HTML, no other address, no frame around it. Screenshots are `blob:` pictures, painted faces `data:`. `/api` answers are `no-store`. What the page needs beyond that has to be added there, and the browser tests fail on anything that the policy refuses.

| Method | Path | What |
|---|---|---|
| GET | `/api/health` | `{ ok: true, version }` |
| GET | `/api/who` | `{ id, handle, owner }`. The key gives `{ id: "human", handle: "owner", owner: true }`, an invite that person |
| GET | `/api/bootstrap` | `me` (as in `/api/who`), `version`, `updateUrl`, channels (`brief` = first CONTEXT.md line, ≤80 chars), bots (`harness` / `harnessModel` / `effort`), DMs, posted counts, `asks` (open permission questions `{ id, kind, threadId, botId, tool, args, by }`, `by` is the handle of the invited person whose job it is, `ADR-0071`, `ADR-0082`), allowed models, `providers`, `providerCards`, `defaultPermissionMode`, `autoCompact`, `reviewerModel`, `cwd`. Invited people get `me`, `version`, `keep`, `posted`, `asks`, channels, bots, and their own DMs |
| POST | `/api/trust` | `{ ids }`: the owner agrees to these lines. Returns `{ powers }`, what still waits. Bootstrap has `powers` `[{ id, heading, text }]` and `agreedBefore` for the owner (`ADR-0078`). While `powers` is not empty, `/api/say`, `/api/dm`, `/api/mcp/tools`, `/api/providers/health`, `/api/providers/models`, and what looks at or signs in a CLI account answer 403 |
| GET | `/api/thread?kind&id` | messages / thinking / tools / receipts / shortened errors. `replay=1` adds `start`, `end`, and `ask` `{ botId, tool, args, allowed, reviewer }` rows (`ADR-0072`). Verbose tools may include `shot` (`.crew/browser/shots/*.png`) |
| GET | `/api/shot` | `?path=.crew/browser/shots/<file>.png` only. PNG. `..` and other paths 403 |
| POST | `/api/say` | NDJSON stream (`text`, `thinking`, `tool`, `ask`, `receipt`, `settled`, `done`). `receipt` is the `turn.receipt` payload (`ADR-0065`). The run goes on if the reader leaves (`ADR-0071`). `settled` `{ botId }` means that bot's turn is over. Channel: `{ channelId, text }`. DM: `{ kind: "dm", id, text }` (`ADR-0041`). Verbose `tool` after execute may include `output` and `shot` (`ADR-0054`) |
| GET | `/api/humans` | `.crew/humans.json` public view `{ ownerId, humans: [{ id, handle, invited }] }`. Never returns the raw token or hash |
| POST | `/api/humans` | `{ id, handle }` creates/reinvites. Response includes `token` once. SHA-256 hex stored. Reserved ids rejected. Max 16 |
| POST | `/api/humans/revoke` | `{ id }` clears `inviteHash`. Person row stays |
| POST | `/api/dm` | human or watch replay (`threadId` optional) |
| POST | `/api/dm/new` | extra chat with a person (`human__<bot>__t…`; `user__<guest>__<bot>__t…` for an invited person) |
| POST | `/api/stop` | halts every job. An invited person halts only their own |
| GET | `/api/watch` | SSE, read with `fetch` because `EventSource` cannot send the key. `{ posted, asks, dms, botIds, channelIds }`, for the owner also `powers`. `asks` and `powers` are ids |
| GET/PATCH/DELETE | `/api/channel/:id` | detail, update (incl. folders, mode), delete (JSONL stays) |
| GET/PATCH/DELETE | `/api/bot/:id` | detail, update, delete |
| POST | `/api/bots` `/api/channels` | create (reserved ids rejected) |
| GET/POST/DELETE | `/api/bot/:id/skills` `/…/:name` | SKILL.md body, upsert, rm |
| GET | `/api/diff?kind&id` | file-touch list; rows may include `snippet` (unified hunk from last `apply_patch` args on the JSONL event). `undone: true` after an undo. `tool: "disk"` is a change found by comparing the folder (`ADR-0074`) |
| POST | `/api/undo` | `{ kind, id, receiptId }` → `{ files }`. An error, and no file touched, if one of the files changed since (`ADR-0069`), or if the receipt has `disk.undo: false` (`ADR-0074`) |
| GET | `/api/paths?q=` | workspace-relative files `{ paths: string[] }` (depth ≤ 4, cap 50; never `.env` / `.ssh`) |
| GET/POST | `/api/permissions` | Always rules; POST `{ tool: apply_patch\|shell, path?\|command? }` adds a fingerprint |
| DELETE | `/api/permissions` | no query = clear all; `?tool=&key=` deletes one row |
| POST | `/api/permission` | `{ id, decision }`. `id` is from the `ask` row, `decision` is `allow` \| `deny` \| `always`. An id that is not waiting is an error (`ADR-0066`). Invited people may send `deny` only |
| GET | `/api/models?q=` | OpenRouter catalog search |
| POST | `/api/key` `/api/model` `/api/fallback` `/api/allowed-models` `/api/mode` `/api/base-url` `/api/default-mode` `/api/auto-compact` `/api/reviewer` `/api/update-url` `/api/update-check` | config. `update-url` writes `~/.crew/config.json` `updateUrl` (https; http on localhost). `update-check` `{ status: disabled\|current\|available\|error }` — no self-install. Relative download URLs resolve against the `latest.json` URL (`ADR-0039`, `ADR-0040`) |
| GET/PUT | `/api/providers` | `.crew/providers.json` `{ openrouter, claude, codex, grok, opencode }` each harness `{ enabled, binary, customModels: string[] }` |
| GET | `/api/providers/health` | `{ cards }` with `installed`, `version`, `status` (`ready`\|`installed`\|`missing`\|`off`), `login`. PATH + `--version` (3s). Also looks in `%USERPROFILE%\.local\bin` (native Claude), npm, WinGet Links, scoop shims. Does not block bootstrap. |
| GET | `/api/providers/models` | `{ openrouter, claude, codex, grok, opencode }` each `{ id, label }[]`. OpenRouter = whitelist. Harness lists: `customModels` first, then CLI (`grok models`, `opencode models`, Claude `--help` aliases, Codex `~/.codex/models_cache.json`) plus current fallbacks. Cached 60s; cleared on `PUT /api/providers`. |
| POST | `/api/attach` | write files under `inbox/` (no `..`, no `.env` / `.ssh`) |
| POST | `/api/compact` | `{ kind, id }` → `{ ok, summary, keptFrom, model }`. 400 if missing id or empty summary. Uses Jobs Compact implementation (`compact.model`, else workspace default). Optional `compact.botId` still wraps that person's Soul if present. Empty model = default. Appends `thread.summary`; JSONL not rewritten. Auto-compact honors `autoCompact` (off = only `/compact`) |
| GET | `/api/compact-status` | `?kind&id` → `{ posted, keep: 80, hasSummary, lastCompactAt }` |
| GET | `/api/jobs` | `{ title, compact, vision, read }` each `{ model, botId, harness, harnessModel }`. Missing file → empty models, nulls |
| GET/PUT | `/api/mcp` | `.crew/mcp.json` `{ servers: [{ name, enabled, command, args, env, url, headers }] }`. Stdio or HTTP. Max 8. Missing file → `[]`. Secrets in `env` and `headers` come as their ends (`sk-o…abcd`, or `****`). Sent back like that they stay as they are; 400 if it is not clear which one is meant (`ADR-0080`) |
| GET | `/api/mcp/tools` | `{ tools: [{ name, description }] }` from live initialize + `tools/list`, plus `mcp_<server>_resources_*` / `_prompts_*` when advertised (`ADR-0038`). Dead servers skipped |
| PUT | `/api/jobs` | same shape. `botId` null or an existing bot (not reserved). `harness` null or `claude\|codex\|grok\|opencode`. 400 on bad id. Writes `.crew/jobs.json` (not `config.json`) |
| GET | `/api/accounts` | per CLI `{ defaultId, accounts: [{ id, name, kind: login\|key, vendor?, key?, signedIn, plan? }] }`. `key` is only its ends. `computer` is always first. Bootstrap has the same list without `signedIn` (`ADR-0073`) |
| POST | `/api/accounts/:cli` | `{ name, kind, key?, vendor? }`. 400 on a bad key or a sign-in token |
| PATCH DELETE | `/api/accounts/:cli/:id` | `{ key }` or `{ default: true }`. DELETE: 409 while a person here uses it, 400 for the default; deletes its folder |
| POST | `/api/accounts/:cli/:id/sign-in` | opens the CLI's own sign-in in a terminal (Windows) → `{ opened, command }` |
| GET/PUT | `/api/dm-prefs` | `.crew/dm-prefs.json` `{ archived, deleted, modes }`. Deleted omitted from bootstrap `dms`; archived flagged. `modes[threadId]` is that DM's permission mode (`ADR-0041`). JSONL stays |
| POST | `/api/thread-title` | `{ kind, id }` appends `thread.titled` (last wins). Title job is not a channel wake |
| GET/PUT | `/api/floor` | channel furniture `{ channelId, furniture: [{ id, kind, x, y }] }`. Kinds `plant\|lamp\|sofa\|shelf\|rug`. Max 24. GET `?id=`. PUT `{ id, furniture }`. Unknown channel 400 (`ADR-0059`) |
| GET/PUT | `/api/looks` | `{ bots, humans }` each `{ [id]: { skin, hair, top } }`. Owner may set a bot or human. Invited people only themselves (`ADR-0060`) |

`/clear` in the composer is a sessionStorage bookmark, not a JSONL truncate. Export downloads the current thread JSON.

## Office chrome

- Code: plain ES modules, no bundler. `public/app.js` starts the page. Each file in `public/office` is one part of it (`rail.js`, `composer.js`, `ask-card.js`, and so on). `state.js` holds what they share. `page-scripts.test.ts` fails on an unused file, a broken import, or a file over 600 lines.
- Look: deep green surfaces, one brass accent for the primary action and the current room. Bricolage Grotesque for names and headings, IBM Plex Sans for reading, Plex Mono for paths and code. Fonts are served from `public/fonts`; the page makes no external request.
- App **top bar**: Crew brand, workspace path, identity chip, Floor toggle. The chip has the handle of who you are. Paste an invite there and the page loads again as that person (`localStorage crew.inviteToken`, sent instead of `crew.key`); empty it to be the owner. For invited people `<html class="guest">` hides what only the owner can do. Crew.exe also shows Open project and window min/max/close (frameless). Split: drag a chat from People onto **Drop beside**, or drag the grip on the right edge of the left chat. Ctrl+\\ splits, Ctrl+Shift+W closes. Double-click the top bar maximizes Crew.exe. The rail does not repeat the Crew wordmark.
- **Lock screen** (`#lock`, `office/key.js`): opens on any 401. It takes the link, the key, or an invite. `api.js` and `key.js` are the only files that call `fetch`. The key from `#key=` goes to `localStorage crew.key` and out of the address bar; a new link in an open tab loads the page again.
- **The owner's OK** (`#trust`, `office/trust.js`): a list under headings, opened at start and by sending a message while something waits. The message stays in the field. **Not now** has the focus, so a stray Enter agrees to nothing. Until the OK, **Waiting for your OK** stands in the top bar. What came after the first OK is shown alone, as **New since you agreed**.
- Rail: channels, people. Click a person to expand their human DMs (`ADR-0033`, qualifies `0025`): ~3 rows then scroll, newest first. `+` new chat. Pencil / trash on hover (always on touch). Archive / Delete via context menu (`.crew/dm-prefs.json`; JSONL stays). Direct is bot↔bot only. Drag a chat to the right half of the stage to open a second pane. Empty second pane: **Drop a chat here**.
- Thread: each bot has one open block at a time, so two bots working together do not interleave. A block has name, time, folds for thinking and tools, the account (`markdown.js`, escaped before formatting), then the receipt. A file in the receipt opens the files modal at that path. **No files changed** when the receipt is empty. A receipt from the disk has no **Undo** if someone else was at work or a text is missing, and says why (`ADR-0074`). **Undo** asks, then puts the files of that turn back; the receipt then reads **Undone** (`ADR-0069`). An empty thread says what to do and shows the members standing (`.team-line`, `canvas[data-figure]`). A click on one mentions them.
- Chat: folds for thinking/tools, search, files chip, export, Stop, @ / palettes, composer + File / + Folder (saved under `inbox/`). Files modal: each path is a `<details>` row; `apply_patch` rows show the unified hunk in `<pre class="diff">` (no Accept/Reject). Browser screenshots from `browser_screenshot` appear in the tools fold (`GET /api/shot`, `.crew/browser/shots/*.png` only) — not in the channel account (`ADR-0050`). While a turn runs, each working bot's block shows a live activity line until its account arrives. Live `say` folds the PNG onto the same tool row after `onToolDone` (`ADR-0054`).
- Composer: empty dock is `+` (bottom left) and **one action button** (bottom right). `+` opens File / Folder. Enter sends (IME-safe); Shift+Enter newline. `@path` from disk. `/` command palette (UI only).
  While a turn runs the action button becomes red **Stop**; typing during a run turns it into **Queue** — Enter parks the draft as a queued chip (× removes) that auto-sends oldest-first when the run finishes.
  `POST /api/say` streams `{"type":"ping"}` heartbeats every 5s and the server sets `idleTimeout: 255`, so Bun's 10s idle timeout cannot cut a silent tool phase; the UI ignores ping rows and maps a dropped stream to "Connection to the office was lost…".
- Person sheet has a **Reasoning effort** select (Default / Minimal / Low / Medium / High / Max) persisted via `PATCH /api/bot/:id` (`effort`). Default sends nothing; OpenRouter turns send `reasoning_effort`, OpenCode turns send `--variant`.
- Faces (`office/faces.js`): `.avatar[data-face]` shows head and shoulders of the floor character (`portrait` in `floor-people.js`), or the `icon` if the person has one. `lookFor` reads `/api/looks`; without a saved look, `lookOf(id)` derives one from the id. It is written when the person is saved.
- Person/channel **Id** is a locked field. Person **Rooms** are editable only on create; after that, membership is the channel sheet.
- Desk: a head count, the **floor**, then the people with their role (first `SOUL.md` sentence, headings skipped) or current activity. `#desk-grow` widens the desk (`localStorage crew.deskWide`). Looks and the furniture kit are in a closed `<details id="floor-decor">` under the floor.
- Floor (`ADR-0063`, `ADR-0076`): `floor-iso.js` is pure and tested: projection, one seat per person (`seatSlot`), what stands on the table (`tableThings`), doors, the sign (`boardSpan`), BFS pathing, label placement without overlap (`placeLabels`), and the light by hour (`lightFor`). `floor-room.js` paints what stands still, kept until the zoom, doors, rugs, sign, or light change. `floor-things.js` draws furniture and lists the light sources (`lightsOf`). `floor-people.js` draws a character once per look, pose, direction, frame, and size. `floor-game.js` has the loop, camera, labels, and input, and lays the light over the scene with `multiply` on an opaque canvas. Names and bubbles are drawn in screen pixels, so zoom does not change their size. Laptops light up in the colour of the pose (thinking / working / writing). Click the floor to walk, a person to open their DM, a door to enter that channel; hold a kit item and click to place it. A mention in a bubble sends a note from that desk to the mentioned one (`sendNotes`), and a human post without a mention sends it to the lead. Mentions in code send nothing. Drag pans, wheel zooms, double-click fits. An idle room redraws about 11 times a second, and about 30 while a bubble is open. Walking, dragging, and notes get every frame. `prefers-reduced-motion` stops idle movement, typing, and notes. `floor.json` stays in CSS px (/8 to tiles, clamped to the room). A 32ms watchdog keeps the scene alive when WebView2 pauses rAF (`0.12.9`), and there is never more than one loop. The canvas has one pixel for each pixel of the screen (`devicePixelContentBoxSize`).
- **Replay** in the chat header plays the last job from the log (`ADR-0072`). The player replaces the message box: previous and next job, play, position, speed (1x, 2x, 4x), close. The floor is big meanwhile. Not in the header on phones; `/replay` works there.
- Chat header `.room-brief` is the first CONTEXT.md line for that channel, or **No About — bots will ask, not invent.** Click opens the channel sheet. Hidden on DMs.
- Channel **Files** are workspace-relative folder hints. The office strips the project cwd, resolves a unique `/api/paths` match when you pick a file or folder, and drops `..` / `.env` / `.ssh`. PATCH `/api/channel/:id` sanitizes the same way.
- Chat header `#work-chip` shows who is working (`2 people working`); hidden when idle. Plan-approve is a later JSONL event — no extra LLM call.
- Chat header `#context-chip` (pane-1 uses the class): `{posted}/{keep}` or `{posted}/{keep} · compacted` when a `thread.summary` exists. Hidden below half the window. Updates on thread open and after compact. Auto-compact when posted > keep * 0.7, once per thread (`sessionStorage` `crew.autoCompact:{kind}:{id}`).
- New channel/person: full sheet, random locked slug, + File / + Folder.
- **Empty workspace (no channels)**: panes read **No rooms yet** and boot opens the **Welcome to Crew** dialog — first channel, lead, optional teammate, work mode — one submit creates the bots then the channel (`POST /api/bots`, then `POST /api/channels` with `memberBotIds` + `leadBotId`). Skip for now hides it for the session (`sessionStorage crew.onboard.skip`). A five-step **intro tour** (office, mentions, the desk, DMs, safety rails) opens after the first setup and replays from Settings → About (`localStorage crew.tour.done`).
- Settings: a window of one size, pages on the left (a row on phones). Provider cards fold with `.provider-open`; OpenRouter starts open only without a key. Pages: **General** (default/fallback, new-room mode, auto-compact, notifications (`localStorage` `crew.notify`), People invites: Create invite / list / revoke; token once, hash never), **Providers** (OpenRouter key/base URL/whitelist + Claude/Codex/Grok/OpenCode cards with custom models; replaces Models), **Jobs**, **MCP** (stdio or HTTP servers in `.crew/mcp.json`; tools, resources, and prompts on Crew-native turns), **Permissions** (Always add/remove + reviewer), **About** (version + workspace path; Updates: GitHub Releases feed on by default with a checkbox, custom URL override, Check button, **Install <version>**). Updates flow per `ADR-0062`. Crew.exe × hides to tray (`ADR-0039`); update feed + signed silent install per `ADR-0062`.
- **Implementation picker** (`ADR-0031`): search, left All + provider logos, right model list. Used for Person Model and General Default. Groups are Crew providers, not OpenRouter vendors. OpenRouter = whitelist; a harness = that CLI's models + `customModels` when the card is enabled and installed. Picking a harness stores `harness` + `harnessModel`. Enabled Grok / Claude / Codex / OpenCode Person turns spawn that CLI (`ADR-0034`, `ADR-0035`). The menu is portaled into the open `<dialog>`; Settings tab switch closes it.
- Jobs: Title, Compact, Vision, and Read use the OpenRouter slice of that picker (`ADR-0043`) — no harness groups. Empty Title/Compact = Default. Empty Vision/Read = Off. `botId` on disk still wraps Soul if set. `resolveJobModel` ignores leftover `harness` / `harnessModel`. Job runtime is OpenRouter `complete()`.
- Person sheet **Chat titles** picks that person's title model (empty = Jobs Title default). Title job wraps that person's Soul.
- Direct list title prefers latest `thread.titled`. First human post on a human DM runs the title job. Chat header **Regenerate title** is only on a human DM (`hidden` chips stay hidden: `.chip[hidden]`).
- Attach: image `png|jpg|jpeg|webp|gif` with a vision agent set captions in English; the human post prepends `[image inbox/x.png: CAPTION]` plus the `Attached:` path list. Vision Off or failure = path only.
- Icon dropdown. `?` on modal fields (hover after the pointer moves, not click and not on open-focus).
- Skills: list on Person; add/edit is its own sheet. Modal scrollbars match the dark theme.
- Sheet dialogs use `display: flex` only while `[open]`, so Cancel / Close hide them.
- Buttons: Save/Send/Allow brass, Delete/Deny/Stop red, with icons.
- Phone: Menu drawer; desk hidden. Header chips go icon-only (search and export hide). Send stays in the composer.
- Ctrl/Cmd+K jump palette over channels, people, DMs. Jump opens in the **active pane**.
- Right-click a channel, person, DM row, or message → English context menu (Open, Open to the right, Open below, Copy id, Copy message, Pin in sessionStorage, Mark unread).
- Split panes: max two in-page columns (`#pane-0` `#pane-1`), not OS windows. Open to the right / below, or drag a rail row (`application/x-crew-thread`). Each pane has its own log and composer. X on pane-1 closes the split. One in-flight run at a time: submit or `/retry` from the other pane toasts `Wait for the current run to finish.` and does not POST `/api/say`. Sequential send after `done` is allowed.

## Composer slash

Palette in the composer (`/` + Enter). Same ids as the table. Not a CLI TUI.

| Command | What |
|---|---|
| `/help` | list commands (sheet `#slash-help`, one English line each) |
| `/clear` | hide older messages; JSONL stays |
| `/compact` | `POST /api/compact` `{ kind, id }` of the active pane. 200 toast `Compacted.` and refresh the context chip. 400/404 toast `Compact is not ready yet.` (no throw) |
| `/stop` | halt the in-flight run |
| `/mode` | permission mode sheet |
| `/model` | Settings (default model) |
| `/status` | toast: keep window (80 or bootstrap `keep`), posted count, last compact ts from `GET /api/compact-status` or `compacted: never` |
| `/diff` | files modal for this thread |
| `/replay` | watch the last job of this room again |
| `/export` | download current thread JSON |
| `/new` | new chat when the pane is a human DM; else toast `New chat is for Direct messages.` |
| `/retry` | resend last message |
| `/new-person` | create a bot |
| `/new-channel` | create a channel |
| `/settings` | Settings (General / Providers / Jobs / Permissions / About) |

## Out of this adapter

`crew serve` / multi-human remote: `docs/todos/multi-human-remote.md`. Electron, Discord API, plugin marketplace: later. Harness spawn is `ADR-0034` / `ADR-0035`. MCP is `ADR-0036`–`0038`. Desktop window is Tauri + WebView2 (`ADR-0032`); tray + opt-in updates `ADR-0039`. Not Electron.

The window of Crew.exe shows only the address of its engine. A link in a message opens in your own browser, if it is `http` or `https` (`links.rs`). What the page may ask of Crew.exe is in `capabilities/default.json` (`ADR-0081`). Crew.exe reads the first line that the engine prints and then closes the pipe, so the engine prints with `console.log`, which does not fail without a reader.
