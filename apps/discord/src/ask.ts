import { askText, OWNER_HUMAN_ID } from "@crew/core";

export type AskDecision = "allow" | "deny" | "always";

type AskButton = {
  type: 2;
  style: 2 | 3 | 4;
  custom_id: string;
  label: string;
};

export type AskCard = {
  content: string;
  components: [{ type: 1; components: AskButton[] }];
  allowed_mentions: { parse: [] };
};

/** A message on Discord ends at 2000 characters, and the card has words of its own. */
const MAX_TEXT = 1700;

export function askCardPayload(
  botId: string,
  tool: string,
  args: Record<string, unknown>,
  askId: string,
): AskCard {
  // three backticks would end the box, and what follows would look like words of Crew
  const text = askText(tool, args).replaceAll("``", "`\u200b`");
  const box = `\`\`\`${tool === "apply_patch" ? "diff" : ""}\n${text.slice(0, MAX_TEXT)}\n\`\`\``;
  const fits = text.length <= MAX_TEXT;
  const button = (style: AskButton["style"], decision: AskDecision, label: string): AskButton => ({
    type: 2,
    style,
    custom_id: `crew:${decision}:${askId}`,
    label,
  });
  const yes = [button(3, "allow", "Allow"), button(2, "always", "Always")];
  return {
    content: `Crew: @${botId} wants to use ${tool}.\n${box}${fits ? "" : "\nThat is not all. Open the office to see the rest and to allow it."}`,
    components: [{ type: 1, components: [...(fits ? yes : []), button(4, "deny", "Deny")] }],
    allowed_mentions: { parse: [] },
  };
}

export type AskClick = { decision: AskDecision; askId: string };

export function decisionFromCustomId(customId: string): AskClick | undefined {
  const match = /^crew:(allow|always|deny):(.+)$/.exec(customId);
  return match ? { decision: match[1] as AskDecision, askId: match[2]! } : undefined;
}

/**
 * What runs on this computer is the owner's decision (ADR-0082). The other people of the office may say no,
 * and an account that the office does not know may say nothing.
 */
export function decideAskClick(input: { customId: string; humanId?: string }): AskClick | undefined {
  const click = decisionFromCustomId(input.customId);
  if (input.humanId === OWNER_HUMAN_ID) return click;
  return input.humanId && click?.decision === "deny" ? click : undefined;
}
