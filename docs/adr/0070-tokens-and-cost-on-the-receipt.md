---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The receipt shows tokens and cost

## Context and Problem Statement

Several people can work on one message, and each of them can call a model several times. Nothing in the office said what that cost. Amends [ADR-0065](0065-turn-receipts.md).

## Decision Outcome

1. A provider may yield one `usage` event per call: `input` and `output` tokens, and `cost` in US dollars.
2. The engine adds up the calls of a turn and writes the sum as `usage` on `turn.receipt`.
3. **We never calculate a price.** The cost is what the provider says it charged. Without one, the receipt shows tokens only.
4. If only some calls of a turn reported a cost, there is no cost. A part would read as the whole.
5. Usage arrives after the answer. So the stream is read until `[DONE]`, and for at most two more seconds per read if a server keeps the connection open.
6. Some servers repeat a running total. Only the last one in a call counts.

The reviewer, titles, and summaries run outside a turn and are not counted. CLI people have no receipt.

### Alternatives

- **Tokens times the price in the model list.** It ignores caching, discounts, and price changes.
- **Ask the provider for each generation later.** One more request per call, for a number that the stream already has.

### Confirmation

`openai-provider.test.ts` covers the order, running totals, missing cost, and a server that never closes. `receipt.test.ts` covers the sum.
