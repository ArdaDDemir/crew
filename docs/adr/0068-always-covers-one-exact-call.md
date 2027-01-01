---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# Always covers one exact call

## Context and Problem Statement

`ADR-0018` remembers **Always** by `path`, `command`, `name`, and `id` only. That was complete for `apply_patch` and `shell`. Browser and MCP tools came later (`ADR-0036`, `ADR-0050`) and name their arguments differently. Their key was empty, so **Always** on `browser_open` for one page allowed every page, and **Always** on one MCP query allowed any query.

## Decision Outcome

Amends `ADR-0018`.

1. `apply_patch` is remembered by `path`, `shell` by `command`. Rules already saved for them still match.
2. Any other tool is remembered by all of its arguments, in a fixed order.
3. An old, too wide rule no longer matches, so Crew asks again. It stays listed in Settings until it is removed.

### Alternatives

- **Add `url`, `sql`, and so on to the list.** The next MCP server would bring a name that is not on it.
- **Allow a whole tool on purpose.** It may be useful later, but it needs its own button that says so.

### Confirmation

`packages/core/src/always.test.ts`.
