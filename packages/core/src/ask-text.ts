/** What a question shows before you answer it: all of it. Nobody should allow words that they did not see (ADR-0082). */

/** They move the cursor, turn the text around, or have no width, so they can hide a part of it. */
const HIDING = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

function byNumber(c: string): string {
  const hex = c.codePointAt(0)!.toString(16).padStart(4, "0");
  return hex.length > 4 ? `\\u{${hex}}` : `\\u${hex}`;
}

/** The same text, with the number of each character that could hide something. Line ends and tabs stay. */
export function visible(text: string, keep = "\n\t"): string {
  return text.replaceAll("\r\n", "\n").replace(HIDING, (c) => (keep.includes(c) ? c : byNumber(c)));
}

/** What a tool gets, for the page. */
export function visibleArgs(args: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(args), (_name, value) => {
    if (typeof value === "string") return visible(value);
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([name, inner]) => [visible(name), inner]));
  });
}

/** What a tool gets, as text: `name: value`, and a sign in front of what a patch takes away and adds. */
export function askText(tool: string, args: Record<string, unknown>): string {
  const signs: Record<string, string> = tool === "apply_patch" ? { old_text: "-", new_text: "+" } : {};
  const lines = Object.entries(args).flatMap(([name, value]) => {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    if (!signs[name]) return `${name}: ${text}`;
    return text ? text.split("\n").map((line) => signs[name] + line) : [];
  });
  return visible(lines.join("\n"));
}
