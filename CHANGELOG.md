# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions: [`docs/versioning.md`](docs/versioning.md).

## [Unreleased]

## [0.21.0] - 2027-01-02

### Security

- **Commands ask before they use the network**, also in `auto-accept`: `npm install`, `git push`, and the like. The card says "with the network", and Always remembers it. On Linux no program gets past this. On Windows it stops npm, Git, curl, pip, Bun, and Node, but not a program that means harm ([ADR-0087](docs/adr/0087-commands-ask-for-the-network.md)).
- **Linux has the sandbox too**, with `bubblewrap`. There, commands also cannot read the keys in your home folder, such as `.ssh`. Crew says at the start if a system has no sandbox.
- In a worktree, a command can no longer lead `.git` to another folder.

### Fixed

- A `SKILL.md` with an empty `name:` no longer takes the line below it as its name.
- A wrong heartbeat interval from Discord no longer makes Crew send without a pause.

## [0.20.0] - 2027-01-02

### Security

- **Commands run in a sandbox on Windows.** They can write only in the project, cannot read Crew's keys, and cannot change what starts programs later, such as `.git/hooks`. A command that needs more asks you, also in `auto-accept`. Git Bash, `git push -u`, and `bun install` in a workspace are of that kind. `full-access` works as before ([ADR-0086](docs/adr/0086-commands-run-in-a-sandbox.md)).

### Changed

- What a command starts in the background ends with the command, on Windows.

## [0.19.0] - 2027-01-02

### Changed

- The card of a question shows what would change, and everything else that goes to the tool. In the terminal and on Discord it does too, where a long command was cut without a word.
- On Discord only your own account can press Allow and Always. Map it to `human` in `discord.json`. The person who asked can press Deny.
- A job from an invited person asks you before it changes a file or runs a command, in every room. The question says whose job it is.
- In a command on Windows, a script of the project needs `.\` in front of its name, as in PowerShell. A script that is an MCP server needs it in `mcp.json` too.
- The browser tools of Crew.exe take Playwright from `.crew\browser` in your home folder, and no longer from the project. The first try says what to run there.
- In `supervised` and `auto`, people ask before they change their own soul and skills.
- The people's browser keeps its sign-ins in your home folder. They have to sign in once more, and you can delete what is in the old `.crew/browser` of a project, except `shots/` with the pictures of your chats.
- Crew.exe no longer takes its settings from the `.env` of a project. Put your key into Settings → Providers. Others, such as `CREW_MODEL` or `DISCORD_BOT_TOKEN`, can be environment variables of your Windows account.

### Fixed

- **Crew did not open without an API key**, although Settings is the place to add one. Now it opens, and says what is missing when you give the first job.
- Links in messages did nothing in Crew.exe. They open in your browser, and show their address when you point at them.
- When you and an invited person had a job at the same time, Stop could end the wrong one, and the questions of one job were answered with no when the other one ended.
- A Discord message that failed could end the office.
- A room or a person whose file is not valid JSON, for example after a merge conflict, is named in the error.
- Crew.exe lost its office when the engine printed a second line. Discord did that as soon as it was connected.

### Security

- **Crew.exe ran code from the folder you opened.** If a project had a `bunfig.toml` that names a script, the engine ran that script as soon as you opened the folder, without a question. A `.env` there could change the address of the model. All versions so far do this, so update before you open a project that is not yours.
- **The office needs a key.** Crew makes one at each start and puts it in the link it prints; Crew.exe does this for you. The address alone shows a locked page. Before, any program on the computer could give jobs, and a person with `shell` could set their own room to `full-access` ([ADR-0077](docs/adr/0077-the-office-needs-a-key.md)).
- **A project waits for your OK.** The files of a project can start programs, send your messages and your API key somewhere, allow commands, and let people in. All of that happened as soon as you opened the folder. Now Crew lists it and waits, and asks again for what a later `git pull` adds. An office that you already have asks once. In a terminal it is `crew trust` ([ADR-0078](docs/adr/0078-a-project-waits-for-its-owner.md)).
- **Git can start programs by itself**, and a project from a zip can name them. They ran when a person used `git status`. The list for your OK has them now ([ADR-0085](docs/adr/0085-what-git-starts-waits-too.md)).
- **Invited people are only themselves.** Without their invite they were the owner. With it they could read your private messages, write as someone else, and allow commands on your computer.
- **A permission is for the real file.** A link in a project could lead a person out of it without a question, and `.env` could be read under its short Windows name. Crew now follows the path first, and the card shows where it ends ([ADR-0079](docs/adr/0079-a-permission-is-for-the-real-file.md)).
- **People cannot change Crew's own settings with the file tools**, or read its keys and logs. `auto-accept` also asks before a change to files that start programs later, such as Git hooks.
- **A private note is no way out of a supervised room.** The teammate who got one ran commands in the mode of private chats. Now the stricter of both modes counts.
- An id with `../` in a request could read the log of another project and delete a folder.
- **Keys stay with Crew.** Commands, MCP servers, and CLIs had your OpenRouter key in their environment, so one `env` put it into the log and sent it to the model. Now they do not get it, except OpenCode and Codex. Secrets that Crew knows, also from `.env`, are hidden in what tools print ([ADR-0080](docs/adr/0080-keys-stay-with-crew.md)).
- The settings page showed the secrets of MCP servers, and a turn of Claude Code left them in `.crew/harness-mcp.json`. Both are gone.
- Crew puts a `.gitignore` into `.crew/`. Before, `git add -A` could publish your private chats, your key, and the sign-ins of the people's browser.
- On Linux and macOS, a link in the place of a log could make Crew write into your `.bashrc`. Settings and logs can now be read only by your account.
- **The office page loads nothing from elsewhere and cannot be framed.** Another page on your computer could put it into an invisible frame and let you click Allow ([ADR-0081](docs/adr/0081-the-office-shows-only-itself.md)).
- **Only you say yes.** In a room with `auto-accept`, an invited person could have any command run on your computer, and you were not asked. On Discord, whoever wrote last could press Allow, also a stranger ([ADR-0082](docs/adr/0082-only-you-say-yes.md)).
- **A project could bring its own `git`.** On Windows, a `git.exe` or `npx.cmd` in the folder of a project ran in place of the real one, also for an MCP server that you had agreed to. Its own `playwright` package ran inside Crew.exe when a person opened a page. Programs now come from your PATH only, and that package from Crew's own folder ([ADR-0083](docs/adr/0083-a-program-comes-from-your-path.md)).
- **An update has to be for its version.** Crew.exe took any installer that we had signed, so someone with access to the release page could offer an old version with known holes as the newest. The key that signs updates is also out of the reach of the compiler now: the code of 70 packages ran there and could read it. No version that we ever used is known to be malicious ([ADR-0084](docs/adr/0084-packages-and-updates-are-checked.md)).
- Characters that hide or turn text around appear as their number in questions and in the terminal, so a command cannot look like another one.
- The window of Crew.exe stays on the office, and the page may ask Crew.exe only for what it uses. Nine Rust packages with known holes are updated or gone.
- `crew config set key` asks for your key and does not show it. As part of the command, it stays in the history of your terminal.
- New: [`SECURITY.md`](SECURITY.md) says what protects you, what does not, and how to report a problem.

## [0.18.0] - 2027-01-01

### Added

- **A room learns that there was a private message.** If you wrote to someone in private before giving them a job in a room, their reply says so. The text stays private ([ADR-0075](docs/adr/0075-a-room-learns-of-a-private-message.md)).
- **The floor has day and night.** The sun comes through the windows in the morning, the sky turns orange in the evening, and at night the lamps and the screens light the room. It follows the clock of your computer ([ADR-0076](docs/adr/0076-the-floor-is-drawn-with-light.md)).
- People who do not fit at the table work with a laptop on their knees.

### Changed

- **New graphics for the floor and for people.** Smooth characters that blink, walk in eight steps, and type. New room, furniture, and table. Everything is drawn for your screen and zoom, so it stays sharp.
- An empty room shows the people who are in it. Click one to mention them.
- Every chat is a sheet on a darker desk, also when two are side by side. The floor is larger on large screens.
- The sign on the wall shows the name of the person in a private chat. It said "1:1".
- **New icon** for Crew.exe and the browser tab: the lamp from the office table. The old one had grey corners and only one size.

### Fixed

- The floor was blurred at more than half of the window sizes we measured, and after the window moved to a screen with another scale.
- In a browser tab in the background, the floor started one more paint loop every second and never ended them. After 20 seconds it was painted more than 20 times in every frame.
- While a speech bubble was open, the floor was painted in every frame of the screen, which is 180 times a second on a fast one. Now it is 30.
- Two laptops on the table stood in each other when six people were in a room.

## [0.17.0] - 2027-01-01

### Added

- **Receipts for people on Claude Code, Codex, Grok, and OpenCode.** Crew compares the project folder before and after their turn, so the receipt lists the files that really changed, whatever the reply says. Undo works if nobody else was working at the time. If someone was, the receipt names them ([ADR-0074](docs/adr/0074-cli-receipts-from-the-disk.md)).

## [0.16.0] - 2027-01-01

### Added

- **Replay** plays the last job of a room again, in the thread and on the floor, with pause, speed, and a position bar. It reads the log: no model is called and no file changes ([ADR-0072](docs/adr/0072-replay-from-the-log.md)). Also as `/replay`.
- **Several accounts for Claude Code, Codex, Grok, and OpenCode**, each a sign-in or an API key. Settings → Providers has the list and the default; a person can have another account. Signing in happens in the CLI's own window, and Crew never changes accounts by itself ([ADR-0073](docs/adr/0073-several-accounts-for-a-cli.md)).
- Work that is handed over with `@` flies across the floor as a note. What you post is a speech bubble there too.

### Changed

- **People have the same face everywhere**: their character from the floor, in the list, the thread, and the room. A symbol you picked for someone stays. Someone who never chose a look gets one from their id, where everybody used to look the same.
- The Person sheet shows the character and changes it as you click. The welcome window shows the first team while you name them.
- Settings has one size and its pages on the left. Provider cards fold, so the CLIs and their accounts are in view.
- Switches instead of checkboxes, one style for all selects.
- People with Claude Code and no model use `sonnet`, which is always the newest one. The model list has the current Claude models.

### Fixed

- People with Claude Code failed with "unknown option '-m'". Crew now uses `--model`.
- Codex people failed in a folder without git.
- A short connection loss ended a Codex turn, although Codex tries again by itself.
- A sheet opened again at the place where the last one was scrolled to.
- With an MCP server enabled, Codex, Grok, and OpenCode people got a flag they do not know and failed. Only Claude Code gets the MCP servers now.

## [0.15.0] - 2027-01-01

### Added

- **Undo** on a receipt puts the files of that turn back. If you changed one of them in the same spot since, nothing is touched and the file is named. Commands are not undone ([ADR-0069](docs/adr/0069-undo-a-turn.md)).
- A Windows notification when someone needs your permission and you are in another window. On in Crew.exe; in a browser, switch it on in **Settings** ([ADR-0071](docs/adr/0071-waiting-questions-and-notifications.md)).
- The receipt shows the tokens of the turn, and the cost if the provider reports one ([ADR-0070](docs/adr/0070-tokens-and-cost-on-the-receipt.md)).

### Fixed

- Crew.exe never updated itself. Since 0.11.0 the update feed had a date that the updater could not read. The feed of 0.14.0 was corrected after its release, so older versions can update too.
- A permission card came back neither after a visit to another room nor after a reload, so the person waited until you pressed Stop. Now it does, and the room is marked in the list.
- A reload or a closed window ended the run. Now the run goes on.
- Replies to one room showed up in the room you had opened meanwhile.
- On Linux, rooms and people were listed in a random order.

## [0.14.0] - 2027-01-01

### Security

- **Install** in the browser office checks the release signature before it runs anything. It used to download and run whatever https address the request named. Crew.exe already checked.
- **Always** on a browser or MCP tool covers that exact call. It used to cover every later call of the tool, so one allowed page allowed all pages. Rules saved for these tools will ask once more.

### Added

- A DM shows what the person is for under their name: the first line of their soul, or **No soul yet. Works as a generalist.** Click it to write one.

### Changed

- A person without a soul, standing orders, or skills is now told so, and told not to invent a specialty. The text a new `SOUL.md` starts with counts as not written. Teammates see it in the member list too.

### Fixed

- The settings button failed in a second chat with the same person.
- The line under a room's name was cut off in a narrow window.

## [0.13.0] - 2027-01-01

### Security

- **A web page could drive the office** (`ADR-0064`). Any site open in your browser could post to `127.0.0.1:7734`, and on `auto-accept` that reached the `shell` tool. The office now refuses foreign `Host`, `Origin`, and cross-site requests. Affects every release up to 0.12.9.
- **An answer could approve the wrong request** (`ADR-0066`). When two people asked for permission at once, **Allow** went to the last ask, whichever card you clicked. Each ask now has its own id, in the office and in Discord.

### Added

- **Turn receipts** (`ADR-0065`). Under each reply the office shows the files that turn changed, lines added and removed, and the commands it ran. They come from the engine's tool log, not from the model. Click a file to see its diff. CLI harness turns have none.
- Replies render tables, lists, quotes, and links.
- Messages show their time. An empty room suggests who to mention.
- The floor can be expanded with one button. Its windows follow the time of day.
- `bun run demo`: the real office and engine with a scripted model. No API key.
- `bun run typecheck` (strict) and `bun run check`. CI runs both the typecheck and the tests.
- `bun run desktop:smoke` runs a job in the built Crew.exe window.
- `bun run test:browser` drives the demo in Chrome: a job, two permission cards, and the floor. CI runs it too.

### Changed

- **New look.** Deep green with one brass accent. Fonts ship with the app, so the office makes no request to Google.
- **The floor is redrawn** as an isometric room with one light direction. Everyone has their own seat. Names and speech bubbles stay readable at any zoom and do not cover each other.
- When two people work at once, each keeps their own block in the thread instead of interleaving.
- People show their role instead of "Online". The context counter appears only once the window is half full.
- `shell` no longer blocks the server. Two people can run programs at once, and Stop and the stream heartbeat work while a command runs.
- A timed-out `shell` command is killed with its child processes.
- The web server is a route table with one dispatcher.

### Fixed

- **The Windows installers did not contain the engine.** Crew installed from the setup.exe or MSI could not start. Only the portable zip worked. The installers now carry the engine and the office pages, and the build fails if they do not.
- A message sent while a room was still loading could vanish from the screen, along with its permission card. Opening two rooms quickly could show one room's messages in the other.
- The engine ends with Crew.exe, however it is closed. One left behind would have locked its own file and blocked the next update.
- A run hung forever when two people waited for permission at the same time.
- `apply_patch` wrote `$$`, `$&`, and `$1` as replacement patterns, which corrupted code containing them.
- A malformed JSON body is a 400 JSON error instead of an HTML stack page.
- `--cors` allows `PATCH`.
- `desktop:build` without a signing key crashed at the last step.
- Broken characters in the docs, the tray menu, and the icon list. A test now keeps them out.

## [0.12.9] - 2026-08-31

### Changed

- **Wall decorations now mount in the wall plane.** The whiteboard, clock, window and doors are drawn skewed into the isometric wall (affine transform per wall) instead of flat axis-aligned rectangles floating on a diagonal slab. Walls gained a top cap, gradient face, wainscot with bead lines and a baseboard.
- The canvas floor reads as a **warm wooden meeting room**: plank floor, cream walls with terracotta wainscot, whiteboard + wall clock + window with a light shaft, bookshelf / water cooler / plant props, and the team sits around a real wooden meeting table with chairs and open laptops when busy.

### Fixed

- **Crew.exe WebView2 occlusion fix.** When Windows considered the office window occluded, WebView2 paused rAF AND all timers — the floor froze mid-animation and every click appeared dead. Crew now launches its webview with occlusion-backgrounding disabled and a 32ms watchdog keeps the scene alive even when throttled.
- **Mojibake purge.** PowerShell writes had double- and triple-encoded every non-ASCII string in the office UI (Members dash, hint dots, tooltips, avatar glyphs, tour copy). A CP1252 reverse-mapper repaired 170+ runs; hint dots, em-dashes and avatar glyphs restored. The floor pane is now a proper column: canvas on top, hint + look swatches + furniture kit below — all clickable (the canvas used to cover them).
- **The office froze again and this one is on us: the floor rewrite re-introduced a second rAF schedule (3 per frame, exponential).** Regression test now asserts exactly one schedule per frame in the shipped file — headless tests could not catch it because rAF does not tick headless.
- **Giant blank white box in tool rows.** Shell output that merely mentioned an old .crew/browser/shots/…png path was rendered as a screenshot image. Shots now attach only to the real rowser_screenshot tool (server + client), broken images remove themselves, and the screenshot frame is size-capped.
- Floor hardening: negative frame-time could crash the walk animation forever (laptop sleep/resume); the engine now clamps it, guards its start position, and boot failures in the floor can no longer take the whole office down.
- **The canvas floor froze the whole app.** Every frame scheduled two more frames (exponential rAF) — seconds after boot the UI went unresponsive. Now a single loop. Also fixed: floor clicks used the wrong screen↔world coordinate space (nothing reacted), the canvas was missing its class (no CSS), You had no start position, and the camera now auto-fits the room on open.
- **0.12.0 shipped a blank floor.** The canvas had no start position (undefined crash on frame one killed the rAF loop silently) and the element was missing its class, so none of the floor CSS applied. Fixed: the room renders, the camera **fits the whole room to the pane** on open (user zoom/pan wins after), and name tags render correctly (they literally said @$m.name before).

## [0.12.0] - 2026-08-31

### Added

- **The floor is a game now** (`ADR-0063`). The 2.5D office is rendered on canvas from scratch: isometric room with checker carpet, walls and a window, doors with `#signs`, a glass meeting table, desks with monitors that light up while their person works, and procedural pixel people built from each person's look (skin/hair/top) with walk, sit, and type animations. A bot's **live account types out as a speech bubble** above its head; a status dot colors the pose (thinking / working / writing). Click carpet to walk (path-finding around desks and furniture), click a person to DM, click a door to enter that channel, drag to pan, wheel to zoom. Layout and pathing live in a pure, bun-tested module (`floor-iso.js`); the renderer is `floor-game.js`. Furniture kit, `floor.json`, and `looks.json` contracts unchanged.

## [0.11.0] - 2026-08-31

Updates go GitHub-native: feed on by default, signed silent auto-update in Crew.exe.

### Added

- **Auto-update via GitHub Releases** (`ADR-0062`). The feed defaults to this repo's `releases/latest` API (opt-out checkbox in About); custom feed URLs still win. Update check runs once per boot, throttled to 24h.
- **Signed silent updater in Crew.exe.** Tauri updater plugin + minisign key (private key stays outside the repo). Crew downloads, verifies, installs, and relaunches itself. The web office (`bun run ui`) gets an assisted flow: `POST /api/update-install` streams the installer to Temp and launches it (UAC/SmartScreen still gate).
- `parseUpdateManifest` understands the GitHub Releases API shape (`tag_name`, `body`, assets; NSIS preferred, then MSI, then portable zip) alongside the existing `latest.json` formats.
- `desktop:build` signs bundles (`createUpdaterArtifacts`) and writes a Tauri-format `dist/latest.json` (signature embedded) plus the `.sig` file for the release.

### Changed

- About → Updates: checkbox for the GitHub feed, **Install <version>** button with progress, download link kept for browsers.

### Fixed

- `parseUpdateManifest` normalizes `v`-prefixed tags (`v0.11.0` → `0.11.0`).

## [0.10.0] - 2026-08-31

Harness turns run, turns survive silence, effort control, one-button composer, welcome office.

### Added

- **Reasoning effort per person.** Person sheet gains Default / Minimal / Low / Medium / High / Max. OpenRouter turns send `reasoning_effort`; OpenCode turns send `--variant`; models without effort support just stay on Default. Persisted on the person and surfaced in bootstrap / bot detail.
- **Composer is one button.** Send becomes Stop while the turn runs. Typing during a run turns it into Queue — Enter parks the draft as a queued chip that auto-sends when the run finishes; × removes it.
- **Working indicator.** A pulsing dot with a live label (`Working…` → latest status) shows in the thread while the bot is at its desk, until the first account, tool card, or error.
- Start screen: a workspace with no channels opens a **Welcome to Crew** dialog — first channel, lead, optional teammate, work mode — and seeds the office in one submit. "Skip for now" stays hidden for the session.
- Intro tour: a five-step guided tour (office, mentions, the desk, DMs, safety rails) opens after the first setup and can be replayed from Settings → About.
- Channel header shows the first CONTEXT.md line, or **No About — bots will ask, not invent.** Empty CONTEXT / RULES / folders still inject `(not set)` so bots ask instead of inventing the product.
- Channel Files store workspace-relative paths. Absolute picks are stripped to the project folder; `..` / `.env` / `.ssh` are dropped. Wiki Office documents About / Rules / Files.
- Public GitHub: `ArdaDDemir/crew`. Windows NSIS/MSI/portable on Releases. MIT license. Wiki for install / office / Discord.
- README credits [Grok Bot](https://x.ai/bot) and [T3 Code](https://github.com/pingdotgg/t3code). `docs/todos/now.md` lists remaining work (evidence in the account, person = specialist).

### Changed

- 2.5D floor: cubicles stay left of the glass, You in the aisle, no overlap stagger. Working chatbox. 10+ members scroll. Doors show member count.
- 2.5D floor: walk into a door to enter that room, click a desk to sit, furniture snaps to a grid, look swatches, You nametag.
- 2.5D floor: enclosed room (left wall), 3-face glass bay, legs, hoodie/polo silhouette, name tags no longer clip, isometric desks.
- 2.5D floor: window and ceiling, diamond carpet, ground shadows, walk facing + step, isometric sofa/plant/lamp, richer glass bay and PCs.
- 2.5D floor: stationary PC desks, chunkier characters, glass/carpet depth, door plaques, compact member list.
- Floor furniture loads once per room (no GET on every presence tick). You look PUT is debounced.
- Floor hint: Click carpet to walk · a person to DM. Holding a kind: Click to place · Esc to cancel. Copy cursor while placing.

### Fixed

- Turns no longer die mid-run. `/api/say` streams a heartbeat ping every 5s and the office server sets `idleTimeout: 255`, so Bun's default 10s idle timeout can no longer cut the connection during a silent tool phase — the UI saw `TypeError: network error` while the turn actually kept running and finished server-side.
- OpenCode turns run again. The brief message is the first positional after `opencode run`, so the array-typed `--file` flag can no longer swallow it as a second attachment (`File not found: Follow the attached Crew brief…`). OpenCode gets a known tool-capable default model (`opencode/big-pickle`) like the other harnesses, instead of falling back to provider auto-routing that picked endpoints without tool use. OpenCode errors surface the real provider message (e.g. rate limits) instead of a generic "OpenCode error".
- Harness exits with no output now show the CLI's last stderr line (e.g. `OpenCode exited 1: Error: Model not found: …`) instead of a bare exit code, and the stderr pipe is drained so chatty CLIs can no longer block.
- A dropped turn stream shows **Connection to the office was lost** with recovery hints instead of a raw `TypeError: network error`.
- An empty workspace no longer shows a fake `#landing` room; the panes say **No rooms yet** until a channel exists.
- Floor: guest cannot remove furniture (no 403 toast). Escape cancels a held plant/lamp/sofa. Holding a kind no longer deletes the piece you click.
- Invalid invite Bearer is 401 on `permission` / `stop` / looks, not treated as the owner.
- Discord Allow/Always/Deny uses the author of that Discord channel, not the last message in any room.
- Floor plant kit is channel-only (hidden on DMs). Esc while placing a plant does not Stop a running turn.
- Identity chip shows **invalid** on a dead token. API errors toast the `error` field, not raw JSON.

## [0.9.0] - 2026-08-29

Humans, Discord, isolated browser, guest lock, 2.5D floor. Loopback only. Not `0.0.0.0`.

### Added

- **Human ids** (`ADR-0047`): a human author may carry `humanId`. Missing id is the owner `"human"`. Owner DMs stay `human__<bot>`; other humans use `user__<id>__<bot>`. Latest-human-wins is per `(botId, humanId)`; other humans’ DMs are unread pointers without their private gist. `.crew/humans.json` stores `{ id, handle, inviteHash }` (SHA-256 hex). `POST /api/humans` shows the raw invite token once; `POST /api/humans/revoke` clears the hash. Loopback `say` still needs no token and posts as owner. `user` is a reserved bot id.
- **`crew serve`** (`ADR-0048`): same office as `bun run ui`. `--cwd` `--port` `--hostname` (loopback only) `--cors <origin>`. Invite as `Authorization: Bearer` or JSON `token`. Invalid token is HTTP 401. Still not `0.0.0.0`.
- **Discord adapter** (`ADR-0049`): `apps/discord`. `.crew/discord.json` maps guild/channel/user. Fail-closed. Incoming `<@id>` becomes `@humanId`. Crew accounts leave as webhook `username` (person name). Engine `handoff.held` / `mention.ignored` post as `Crew`. Token from `DISCORD_BOT_TOKEN`. Core has no Discord.
- **Discord DMs** (`ADR-0051`): mapped human DMs the receptionist → Crew `user__<id>__<dmBotId>` (owner: `human__<bot>`). Bot account returns as a Discord DM. Missing `dmBotId` ignores DMs. Bot-bot DMs stay JSONL-only.
- **Discord ask buttons** (`ADR-0052`): supervised / MCP / browser asks on a Discord-originated turn post Allow / Always / Deny. Only the waking Discord user can click. Always writes `.crew/permissions.json`.
- **Discord `dm_send`** (`ADR-0053`): a channel `dm_send` to the waking human also REST-DMs their Discord user when mapped in `.crew/discord.json`. Unmapped humans stay Crew-only.
- **Browser tools** (`ADR-0050`): `browser_open` / `_snapshot` / `_click` / `_type` / `_screenshot`. `ToolKind` `browser` — auto-accept **asks**. Always deny `file://`, `chrome://`, `javascript:`, `.env` URLs. Live profile `.crew/browser/` via Playwright when installed. Screenshots are desk paths, not the channel account. The office tools fold shows the PNG via `GET /api/shot`. Not the operator's mouse.
- **Office leftovers** (`ADR-0054`): top-bar identity chip (`localStorage crew.inviteToken` as Bearer on `api()` and `/api/say`; empty is owner). Settings → General Create invite / list / revoke; token once; hash never in the UI. `POST /api/humans` and revoke are tokensuz owner only (guest Bearer 403). Live `say` NDJSON `tool` includes `shot` after `onToolDone` (not a new LLM event). Discord outbound is queued per destination and honors `retry_after` / `Retry-After` / `X-RateLimit-Reset-After` without blocking JSONL or wake. `playwright` is a `tools-native` dependency; Chromium is still `bunx playwright install chromium` and is not compiled into Crew.exe.
- **Guest office writes** (`ADR-0055`): a valid invite Bearer may `say` / `dm` / ask / stop and read. Creating bots, channels, attach, compact, Settings, and other POST/PUT/PATCH/DELETE is 403 `owner only`. `GET /api/who` names the chip (`Arda`, not `invite`). Discord outbound that is still 429 after eight attempts warns and drops; Crew JSONL already finished.
- **Isometric floor** (`ADR-0056`): the Members desk is a 2.5D Habbo-like room for the open channel — glass bay, PC desks, seated people. Activity is a pose. Click a seat opens that DM. Walking, clothes, and furniture editing are later. Core is unchanged.
- **Floor walk** (`ADR-0057`): click empty carpet to walk **You**. A writing account walks that person to the glass table. Walking is not a wake. `prefers-reduced-motion` skips the tween.
- **Floor doors** (`ADR-0058`): other channels are doors on the back wall. Click a door opens that channel, same as the rail. Not a wake. Clothes and furniture editing stay later.
- **Floor furniture** (`ADR-0059`): owner places plant / lamp / sofa / shelf / rug on the channel floor. `.crew/floor.json`. Click a piece to remove. Guests see it, cannot PUT.
- **Floor looks** (`ADR-0060`): skin / hair / top on the 2.5D floor. `.crew/looks.json`. You pick under the room; Person sheet sets a bot. Guest may only change self. Not a clothing shop.

### Changed

- Prompt: if soul, standing orders, or channel rules conflict with the latest human message, the human wins. History starts with `[identity] You are @id`.

### Fixed

- `desktop:build` compiles `crew-server.exe` with `--external playwright`. Chromium stays `bunx playwright install chromium`; missing Chromium is `browser unavailable` (ADR-0054).
- `crew dms show` on a thread that was never opened exits 1 with `unknown dm`, like `crew say` on an unknown channel.
- `apply_patch` miss includes a current-file excerpt; duplicate `old_text` asks for a unique hunk.
- `shell` that hits the 30s cap returns `timed out after 30000ms` instead of a silent hang.

## [0.8.0] - 2026-08-28

Held `@` and unknown `@` are visible. Retry and DM pointers stay honest.

### Added

- **Held handoff** (`ADR-0045`): if an account `@coder` after the human already named other bots, Crew does not wake coder. It posts `handoff.held` and an English status line: `@coder was mentioned and will wait for your next message.`
- **Unknown `@`** (`ADR-0046`): `@ghost` (or a bot not in this channel) still does not wake. Crew posts `mention.ignored`: `Unknown @ghost is not a member of this channel.`

### Fixed

- `Inference processing failed` retry cannot use tools and is told not to claim unapplied patches.
- Other bots in prompt history are labeled `[other bot, not you] @id`.
- A DM turn is told the last channel account may be stale and to re-read files.

## [0.7.0] - 2026-08-28

Honesty pack Wave A (`ADR-0043`) and Wave B/C (`ADR-0044`). MCP initialize reports the package version. CLI `woke:` prints before live accounts.

### Changed

- Settings **Jobs** pickers are OpenRouter-only. Leftover `harness` / `harnessModel` in `.crew/jobs.json` is ignored; resolve uses the OpenRouter model or the workspace default.
- `auto` reviewer accepts only `ALLOW` / `DENY` / `ASK`. `YES` and empty replies ask the human. Prompt: ALLOW only if in-workspace, reversible, on-task.
- Channel turns get an unread-DM count + newest gist, not every DM id. A DM is unread only if its last human post is after this bot's last channel account.

### Fixed

- `@` inside fenced or inline code is not a wake. URL `/@user` skip stays.
- `list_dir` hides `.crew`, `.git`, `.ssh`, `.env`, and `.env.*`.
- If a model ran tools and posted no account, the engine writes `I stopped after N tool call(s) without a channel account.`
- Stop on a harness spawn kills the process, then Windows `taskkill /PID /T /F` so grandchildren do not stay alive.
- `mcp_*` tools are not auto-accept shell; they ask (`ADR-0044`).
- Shell `type .env`, `.ssh`, `rm -rf /`, `irm`, and `curl | iex` are denied in every mode, reviewer skipped.
- Shell `>` / `>>` and `git` share the `apply_patch` in-process lock. `old_text not found` tells the model to re-read.
- `crew say` prints `woke:` before streamed accounts (was after).
- MCP `initialize` `clientInfo.version` follows `package.json` instead of a stale `0.6.0`.

## [0.6.0] - 2026-08-28

`latest.json`, DM permission mode, auto reviewer, `crew mode` on DMs.

### Added

- **`dist/latest.json`** (`ADR-0040`): `bun run desktop:build` writes `{ version, notes, url, platforms }` next to the installers. Relative `url` in that file is resolved against the hosted `latest.json` path. Optional `CREW_RELEASE_BASE` prefixes GitHub-style absolute URLs. Still no silent install.
- `GET /api/health` includes `version`.
- **DM permission mode** (`ADR-0041`): new Direct chats use Settings **New room mode**. Mode chip, Shift+Tab, and `/mode` work on a DM. Stored in `.crew/dm-prefs.json` `modes`. Legacy DMs without a row stay auto-accept. DM send streams through `POST /api/say` so supervised can show Allow/Deny cards.
- **`auto` reviewer** (`ADR-0042`): Settings → Permissions **Reviewer model** is actually used. `auto` rooms one-shot that model (`ALLOW` / `DENY` / else ask the human). Empty reviewer still falls back to supervised. Same bind on `crew say`.
- `crew mode <dmId>` sets a Direct thread’s mode in `.crew/dm-prefs.json` (`ADR-0041`).

## [0.5.0] - 2026-08-28

MCP resources/prompts, Windows MSI, opt-in update check, Crew.exe tray.

### Added

- **MCP resources and prompts** (`ADR-0038`): when a server advertises them on initialize, Crew-native turns also get `mcp_<server>_resources_list` / `_resources_read` (`uri`) and `mcp_<server>_prompts_list` / `_prompts_get` (`name` plus extra args). `tools/list` failure no longer drops a resources-only server.
- **Windows MSI** on `bun run desktop:build`: copies `dist/crew-windows-msi/`. NSIS still `dist/crew-windows-nsis/`. Tauri can download WiX/NSIS into the build cache. Portable `dist/crew-windows/` always.
- **Opt-in updates** (`ADR-0039`): Settings → About stores an HTTPS `updateUrl` in `~/.crew/config.json` (`CREW_UPDATE_URL` overrides). **Check for updates** fetches `{ version, notes, url }` (or Tauri `platforms.windows-x86_64`). Crew never overwrites itself; Download opens the URL. Empty URL = disabled. http only on localhost.
- **Crew.exe tray** (`ADR-0039`): × / Close hides to the notification area. Tray menu: Show Crew, Open project, Quit (stops the sidecar). Left-click restores.

## [0.4.0] - 2026-08-28

Crew.exe, Providers picker, harness spawn, MCP, CLI parity, harness permission map, Windows NSIS.

### Added

- **MCP tab** (`ADR-0036`, `ADR-0037`): Settings → MCP lists stdio **or HTTP** servers in `.crew/mcp.json` (env KEY=value, URL). Tools attach to Crew-native turns as `mcp_<server>_<tool>`. Enabled servers are written to `.crew/harness-mcp.json` and passed as `--mcp-config` on Grok/Claude. Dead servers are skipped. Not a plugin marketplace.
- **Harness spawn** (`ADR-0034`, `ADR-0035`, `ADR-0037`): enabled Grok / Claude / Codex / OpenCode Person turns spawn that CLI. **`crew say` / `crew dm` use the same bind.** Supervised does **not** spawn (Crew cards). auto-accept → `acceptEdits` / workspace-write. full-access → bypass/always-approve. `.env` / `.ssh` denied on every CLI. Jobs stay OpenRouter.
- **Crew.exe** desktop shell (`ADR-0032`, `ADR-0037`): native WebView2 window. Portable `dist/crew-windows/`. `bun run desktop:build` also tries a **NSIS** installer into `dist/crew-windows-nsis/` (needs NSIS on PATH). No auto-update, no macOS/Linux bundle.
- Office **custom top bar**: Crew + project path, **Members** toggle, desktop window buttons and Open project when running as Crew.exe. Split by dragging the handle on the **right edge of the left chat** (no split buttons). Drop a chat into the empty pane. Ctrl+\\ still splits; Ctrl+Shift+W closes the extra pane.
- People accordion (`ADR-0033`): click a person to expand their chats (about three visible, rest scroll, newest first). `+` new chat. Right-click a chat to Archive or Delete (log stays). Direct lists only bot↔bot. Drag a chat onto the right half of the stage to open a second pane.
- Settings → **Providers** (replaces Models): OpenRouter card (key, base URL, whitelist + catalog) plus Claude / Codex / Grok / OpenCode cards. Enable, optional binary path, **custom model** ids. Stored in `.crew/providers.json` so a config PATCH cannot wipe it (`ADR-0030`).
- `GET` / `PUT /api/providers`. `GET /api/providers/health` (PATH + `--version`, extra dirs for native Claude / npm / WinGet / scoop). `GET /api/providers/models` (OpenRouter whitelist; harness CLI lists + cache + custom; 60s cache).
- Person `harness` / `harnessModel` on `bot.json`. General default can store `defaultHarness` / `defaultHarnessModel`.
- Grouped searchable implementation picker (All + provider logos) on Person Model, Settings Default, and Jobs Title / Compact / Vision / Read (`ADR-0031`).
- Settings Permissions: Always **Add** (`POST /api/permissions` tool + path/command) and per-row Remove (`DELETE /api/permissions?tool=&key=`). Clear all stays.
- General: new-room permission mode (`defaultPermissionMode`), auto-compact on/off.
- Permissions: reviewer model (empty = `auto` still falls back to supervised).
- About: workspace path (`cwd`).
- Jobs slots persist `harness` / `harnessModel` next to `model` / `botId`.

### Changed

- Docs match the Unreleased office: README / `docs/README.md` / specs no longer say “MCP later” or “spawn later”. Snapshot + gaps: `docs/todos/now.md`.
- Office chrome polish: one Crew wordmark (top bar only), People edit/delete on hover, chat header grid, green Send, stronger empty split pane, icon-only header chips when split or on a phone.
- Settings tabs: General, Providers, Jobs, **MCP**, Permissions, About (`ADR-0030`, `ADR-0036`).
- Jobs Title, Compact, Vision, and Read use the **same** implementation picker as Default model. Empty Title/Compact = Default. Empty Vision/Read = Off. Compact/Vision/Read no longer pick a rail person (`ADR-0031`). Person **Chat titles** is still that person's title model (empty = Jobs Title).
- Composer: `+` bottom-left (file/folder menu), Send bottom-right. Empty dock stays empty besides those.

### Fixed

- Implementation picker painted behind the Settings `<dialog>` top layer or clipped by sheet overflow; the menu now lives inside the open dialog. Switching tabs closes it. Native `<select>` no longer shows a second “Default”.
- Claude “Not installed” when the binary is `%USERPROFILE%\.local\bin\claude.exe` and that folder is not on PATH.
- Codex / Claude picker lists were `--help` leftovers; Codex reads `~/.codex/models_cache.json`, Claude lists current aliases (4.6 / Fable 5).

## [0.3.0] - 2026-08-28

Office chrome: jump, menus, split panes, `@path`, slash, compact layers, Settings Jobs.

### Added

- Ctrl/Cmd+K jump palette over channels, people, and DMs (`ADR-0026`).
- Right-click context menu on channels, people, DMs, and messages (Open, Open to the right/below, copy, pin, mark unread).
- `@path` file mention from workspace (`GET /api/paths`); picking a path leaves `@src/app.ts` in the draft (no inbox copy).
- Composer Enter IME guard (`isComposing` / keyCode 229); Shift+Enter still newline.
- Composer `+ File` / `+ Folder` (and drag-drop). Files land in `inbox/` and are listed on the message.
- `ADR-0023` office sheet chrome (hover help, skill sheet, closed dialogs).
- `ADR-0024` composer attach (`inbox/`), locked ids, Rooms create-only, green/red buttons.
- Several DMs with the same person (`ADR-0025`). Direct groups by person; `+` opens a new chat.
- Files chip shows a readable diff hunk from `apply_patch` args.
- Header shows who is working, like Discord activity in the chat.
- In-page split panes (Open to the right / below, drag from the rail; max two).
- Composer `/` palette: `/help` `/clear` `/compact` `/stop` `/mode` `/model` `/status` `/diff` `/export` `/new` (office `/retry` `/new-person` `/new-channel` `/settings` stay).
- LLM compact: `POST /api/compact` appends `thread.summary`; JSONL stays (`ADR-0028`). `/compact` toasts `Compacted.` Header `#context-chip` shows `{posted}/80` (and `compacted` after a summary). Auto-compact once when posted > 56.
- Settings Jobs (title, compact, vision, read) in `.crew/jobs.json` — not People (`ADR-0029`). `GET`/`PUT /api/jobs`. First human DM post appends `thread.titled`; Direct list uses it. **Regenerate title** in the chat header. Vision captions attached images when a model is set.

### Fixed

- Split pane: submit (and `/retry`) from the idle pane while the other is streaming toasts `Wait for the current run to finish.` and does not POST `/api/say`. Sequential send after `done` still works.
- Re-compact (`summarizeThread`) feeds the previous `thread.summary` as `[previous summary]` before the last 40 posted so a second compact keeps earlier intent. JSONL stays append-only.
- `.chip[hidden]` / `.danger[hidden]` honor the `hidden` attribute (Regenerate title and Stop no longer show on channels).

### Changed

- Modal `?` help is hover (and keyboard focus), not click.
- Modal `?` no longer opens on first paint (open-focus / leftover cursor).
- Skill add/edit is its own sheet; Person only lists skills.
- Modal (and other) scrollbars match the dark theme.
- Cancel / Close actually hide sheet modals (`display: flex` no longer overrides closed dialogs).
- Person/channel Id is a locked field. Person Rooms cannot be toggled on edit.
- Action buttons have color (Save green, Delete red) and icons.

## [0.2.0] - 2026-08-27

Office release: local web UI is a real adapter, skills are SKILL.md, Always persists, history windows.

### Added

- Local office UI (`bun run ui`): Discord-style members + activity, search, files chip, export, `/clear`, Stop, @ / palettes, icon dropdown, `?` help, random locked ids, + File / + Folder, full create sheets (`ADR-0017`, `ADR-0020`).
- `GET /api/watch` SSE so an idle tab sees CLI / other-tab posts.
- Skills: Agent Skills `SKILL.md` (slug + frontmatter + body) in prompt, UI edit/delete, `crew skill rm` (`ADR-0021`).
- Persistent Always in `.crew/permissions.json`; Settings lists/clears (`ADR-0018`).
- Prompt history window of 80; `thread.compacted` appended, JSONL not rewritten (`ADR-0019`).
- Org tools `bot_create`, `channel_create`, `self_update`, `skill_acquire` (`ADR-0022`). Caps 16. Reserved ids `human` / `you` / `everyone` / `engine`.
- Workspace `removeBot` / `removeChannel` (logs stay).
- CLI: `bot update` / `show`, `--soul FILE`, `skill list|show|add|copy|rm`, `/stop`, `config set fallback|allowed`.
- Settings: OpenRouter key, default/fallback, allowed whitelist, search catalog (2+ chars). Rail does not show the model id.

### Fixed

- Modal Close / Cancel / backdrop actually close the dialog.
- Replay no longer leaves everyone “working”; activity is `Thinking` / `Reading index.html` / `Online`.
- Phone: Menu drawer; desk hidden.
- Old 429 JSON in the thread is shortened (no `user_id`).
- Files chip: paths, not `cat` dumps.
- Channel/bot PATCH no longer wipes omitted fields (`memberBotIds: undefined`).
- Settings/Person: one sheet scrollbar; catalog is compact search rows.

## [0.1.0] - 2026-08-27

First cut: hexagonal core, CLI, JSONL, OpenRouter, first local UI.

### Added

- Hexagonal core + JSONL + FsWorkspace. CLI `crew`: bot/channel/say/dm/dms/open/mode/log/config.
- Mention routing, one turn per bot per `say`, human-tagged stop (`ADR-0013`, `ADR-0014`).
- Desk then account (`ADR-0012`). Tools `read`, `apply_patch`, `list_dir`, `shell`. Four permission modes; auto-accept includes workspace shell.
- `dm_send`; human can read every DM (`ADR-0015`). Latest human wins (`ADR-0016`).
- OpenRouter OpenAI-compatible adapter. Default model `z-ai/glm-5.3-flash`.
- ADRs, specs, 0.x versioning. `AGENTS.md` is law (`ADR-0010`).
- First `apps/web` adapter: channel log, DMs, composer, mode (`ADR-0017`).

### Fixed

- OpenAI adapter `tool_calls` shape; Z.AI `Inference processing failed` retries once without tools.
- `@` inside a URL path is not a wake.
- `apply_patch` with empty `old_text` does not overwrite an existing file.
