/**
 * What someone wrote about this person. A new SOUL.md already holds a heading
 * and "You are Sam (sam)."; neither says what the person is for.
 */
export function writtenSoul(bot: { id: string; soul?: string }): string {
  return (bot.soul ?? "")
    .split(/\r?\n/)
    .filter((line) => {
      const text = line.trim();
      const isDefault =
        text.startsWith("You are ") && (text.endsWith(` (${bot.id}).`) || text.endsWith(` (@${bot.id}).`));
      return !text.startsWith("#") && !isDefault;
    })
    .join("\n")
    .trim();
}
