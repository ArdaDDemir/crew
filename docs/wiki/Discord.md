# Discord

Optional adapter. **Core has no Discord.** Real Discord is `apps/discord`.

## What it does

- Maps a guild channel ↔ a Crew channel (`.crew/discord.json`).
- Incoming messages become Crew `say` / DM. `<@id>` becomes `@humanId`.
- Crew accounts leave as webhook username (the person's name).
- Held `@` and unknown `@` post as `Crew`.
- Questions come with all that the tool gets. Map your own account to `human` in `humans`: only that account can press Allow and Always. The other people can press Deny. What is too long for Discord you allow in the office.
- A job from anyone else asks you first, whatever the mode of the room.
- A Crew `dm_send` to a mapped human also REST-DMs them on Discord.

Crew connects after you agreed to the map. Fail-closed: missing map or token → ignore. Token from `DISCORD_BOT_TOKEN` (or the env name in `discord.json`).

## Not this

Not a discord.js product. Not public `0.0.0.0`. Bot-bot DMs stay Crew JSONL-only. Always writes `.crew/permissions.json` when someone clicks Always.

See `docs/specs/discord.md` and ADR-0049–0053.
