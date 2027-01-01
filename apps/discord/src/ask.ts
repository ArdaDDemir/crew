export type AskDecision = "allow" | "deny" | "always";

export type AskButton = {
  type: 2;
  style: 2 | 3 | 4;
  custom_id: string;
  label: string;
};

export type AskCard = {
  content: string;
  components: [{ type: 1; components: AskButton[] }];
};

function toolHint(tool: string, args: Record<string, unknown>): string {
  if (typeof args.path === "string" && args.path.trim()) return `${tool} ${args.path.trim()}`;
  if (typeof args.url === "string" && args.url.trim()) return `${tool} ${args.url.trim()}`;
  if (typeof args.command === "string" && args.command.trim()) {
    return `${tool} ${args.command.trim().slice(0, 80)}`;
  }
  return tool;
}

export function askCardPayload(
  botId: string,
  tool: string,
  args: Record<string, unknown>,
  askId: string,
): AskCard {
  return {
    content: `Crew: @${botId} wants ${toolHint(tool, args)}`,
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, custom_id: `crew:allow:${askId}`, label: "Allow" },
          { type: 2, style: 2, custom_id: `crew:always:${askId}`, label: "Always" },
          { type: 2, style: 4, custom_id: `crew:deny:${askId}`, label: "Deny" },
        ],
      },
    ],
  };
}

export type AskClick = { decision: AskDecision; askId: string };

export function decisionFromCustomId(customId: string): AskClick | undefined {
  const match = /^crew:(allow|always|deny):(.+)$/.exec(customId);
  return match ? { decision: match[1] as AskDecision, askId: match[2]! } : undefined;
}

export function decideAskClick(input: {
  customId: string;
  clickerId: string;
  authorId: string;
}): AskClick | undefined {
  if (input.clickerId !== input.authorId) return undefined;
  return decisionFromCustomId(input.customId);
}
