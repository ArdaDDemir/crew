# Session JSONL

One JSON object per line. Never rewrite a line. `v` is required.

```json
{
  "v": 1,
  "id": "evt_...",
  "ts": "2026-08-27T12:00:00.000Z",
  "thread": { "kind": "channel", "id": "landing" },
  "type": "message.posted",
  "parent": null,
  "payload": {}
}
```

`thread.kind` is `channel` | `dm`.

For `dm`, `thread.id` is `botA__botB` (sorted) or `human__bot`. Extra human chats with the same person: `human__bot__<slug>` (`ADR-0025`). Old two-part ids stay valid.

## Event types (v1)

| type | Who writes it |
|---|---|
| `thread.opened` | engine |
| `message.posted` | human or bot |
| `bot.woken` | engine (routing) |
| `bot.turn.started` | engine |
| `assistant.delta` | engine (desk mutter **and** account tokens; not the channel bubble) |
| `assistant.reasoning` | engine (thinking; live only with `--thinking`) |
| `tool.requested` | engine |
| `permission.asked` | engine |
| `permission.resolved` | human (via adapter) |
| `tool.completed` | engine |
| `file.changed` | engine (`ADR-0074`; one file that differs after a CLI turn) |
| `turn.receipt` | engine (`ADR-0065`; what the turn's tools did) |
| `turn.undone` | human (via adapter; `ADR-0069`) |
| `bot.turn.completed` | engine |
| `dm.opened` | engine |
| `error` | engine |
| `thread.compacted` | engine (`ADR-0019`; prompt window, JSONL stays) |
| `thread.summary` | engine (`ADR-0028`; LLM compact, JSONL stays) |
| `thread.titled` | engine (`ADR-0029`; DM title job, JSONL stays) |
| `handoff.held` | engine (`ADR-0045`; member `@` in an account who did not run this `say`) |
| `mention.ignored` | engine (`ADR-0046`; human `@id` that is not a channel member) |

`message.posted` from a bot is the **account** after desk work (`ADR-0012`). Tool-round mutter stays in `assistant.delta`, not in `message.posted`.

Unknown `type` values: skip, do not crash. Additive types are a patch/minor; renaming a type is a 0.x minor break.

## `message.posted` payload

```json
{
  "author": { "kind": "human" } ,
  "text": "@designer hero yaz @coder api kur",
  "mentions": ["designer", "coder"]
}
```

Author kind: `human` | `bot`. Bot authors include `botId`. Human authors may include `humanId` (slug). Missing `humanId` is the owner `"human"` (`ADR-0047`). Other humans’ DMs are `user__<humanId>__<bot>`.

## `turn.receipt` payload

```json
{
  "botId": "coder",
  "files": [{ "path": "web/pricing.html", "created": true, "added": 4, "removed": 0 }],
  "failed": ["web/old.html"],
  "commands": [{ "command": "bun test", "ok": true, "tail": "12 pass" }],
  "usage": { "input": 1940, "output": 210, "cost": 0.0031 }
}
```

Derived from `tool.requested` and `tool.completed`, never from the account. `usage` is what the provider reported; `cost` is US dollars, and is missing when any call had none (`ADR-0070`). Written just before `bot.turn.completed`.

For a harness turn the files come from comparing the disk, `failed` and `commands` are empty, and there is a `disk` field (`ADR-0074`):

```json
{ "disk": { "checked": true, "alongside": ["designer"], "undo": false, "more": 30 } }
```

`checked: false` means that the folder could not be compared. `alongside` names the bots that could write at the same time. `more` counts changed files that are not listed. A file that is gone has `deleted: true`. A file whose text was not read has `added` and `removed` 0.

`privateMessage: true` means that the same human wrote to this bot in a DM since its last job in this room (`ADR-0075`). Nothing else about that message is logged here.

## `file.changed` payload

```json
{
  "botId": "coder",
  "path": "web/index.html",
  "patches": [{ "oldText": "<h1>Old</h1>\n", "newText": "<h1>New</h1>\n", "existed": true, "place": { "before": "", "after": "<p>" } }]
}
```

Patches go from top to bottom. `existed` means that the file was there before. `deleted` means that `oldText` is the whole file that is gone. Without `patches` the text was not read, or was too long for the log.

## `turn.undone` payload

```json
{ "botId": "coder", "receiptId": "evt_...", "files": ["web/pricing.html"] }
```

`receiptId` is the `turn.receipt` whose patches were taken back. `tool.completed` of an `apply_patch` may carry `place` `{ before, after }`: up to 80 characters on each side of the patch (`ADR-0069`).

## `thread.compacted` payload

```json
{ "keptFrom": "evt_...", "dropped": 12 }
```

Prompt readers start at `keptFrom` (a `message.posted` id) and keep at most 80 messages (`ADR-0019`). The log file is not truncated.

## `thread.summary` payload

```json
{ "text": "User intent: …", "keptFrom": "evt_...", "model": "z-ai/glm-5.3-flash", "botId": null }
```

Latest summary is a user note in the prompt, then windowed `message.posted` after `keptFrom` (verbatim). `tool.completed` bodies stay out of `buildHistory` (`ADR-0028`). The log file is not truncated. Empty model text is not stored.

## `thread.titled` payload

```json
{ "title": "Hello Coder", "description": "First hello in Direct.", "model": "z-ai/glm-5.3-flash", "botId": null }
```

Append-only. Last event wins. Title ≤ 48 chars. Description is one line. Direct list prefers this over the first-message gist (`ADR-0029`). The log file is not truncated.
