// Names, faces, and DM titles.

import { escapeHtml } from "./dom.js";
import { state } from "./state.js";

export function parseDm(id) {
  const parts = String(id).split("__");
  if (parts[0] === "human") {
    return {
      withHuman: true,
      other: parts[1],
      a: "you",
      b: parts[1],
      conv: parts.slice(2).join("__"),
    };
  }
  return {
    withHuman: false,
    other: null,
    a: parts[0],
    b: parts[1],
    conv: parts.slice(2).join("__"),
  };
}

export function dmHeadline(id) {
  const p = parseDm(id);
  if (p.withHuman) return displayName(p.b);
  return `${displayName(p.a)} · ${displayName(p.b)}`;
}

export function dmWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = start(new Date()) - start(d);
  if (diff === 0) return "Today";
  if (diff === 86400000) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function dmSubline(row) {
  if (row.withHuman) {
    if (row.lastWho && row.lastWho !== "you") {
      return `${displayName(row.lastWho)} messaged you`;
    }
    return "with you";
  }
  return `${displayName(row.a)} chatted with ${displayName(row.b)}`;
}

export function isWatchingDm(id) {
  return state.kind === "dm" && !parseDm(id).withHuman;
}

export function latestHumanDm(botId) {
  return (state.bootstrap?.dms ?? []).find((d) => d.withHuman && d.b === botId);
}

export function humanChatsFor(botId) {
  return (state.bootstrap?.dms ?? [])
    .filter((d) => d.withHuman && d.b === botId)
    .slice()
    .sort((a, b) => String(b.lastTs).localeCompare(String(a.lastTs)));
}

const FACES = {
  you: { glyph: "●", bg: "#2c313a", fg: "#d7dbe2" },
  lead: { glyph: "◆", bg: "#24344f", fg: "#9bb6e3" },
  designer: { glyph: "✦", bg: "#3f2a38", fg: "#e2b0c8" },
  coder: { glyph: "λ", bg: "#1d3a36", fg: "#8fd0c1" },
  tester: { glyph: "▣", bg: "#3a311c", fg: "#ddc07a" },
  researcher: { glyph: "※", bg: "#2a382c", fg: "#a9c9a0" },
};

export function botIdFromWho(who, botId) {
  if (who === "you") return "you";
  if (botId) return botId;
  const m = String(who).match(/@([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : "bot";
}

export function faceFor(id) {
  let n = 0;
  for (const ch of id) n = (n * 33 + ch.charCodeAt(0)) % 360;
  const hashed = {
    glyph: (id[0] || "?").toUpperCase(),
    bg: `hsl(${n} 18% 22%)`,
    fg: `hsl(${n} 28% 78%)`,
  };
  const stock = FACES[id] ?? hashed;
  const bot = state.bootstrap?.bots?.find((b) => b.id === id);
  if (bot?.icon) return { ...stock, glyph: bot.icon };
  return stock;
}

export function displayName(id) {
  if (id === "you") return "You";
  const bot = state.bootstrap?.bots?.find((b) => b.id === id);
  return bot?.name || id;
}

function knownPing(id) {
  if (id === "everyone" || id === "you") return true;
  return Boolean(state.bootstrap?.bots?.find((b) => b.id === id));
}

export function mentionHtml(id) {
  if (!knownPing(id)) return "";
  const name = id === "everyone" ? "everyone" : displayName(id);
  const tip = escapeHtml(`${name} · @${id}`).replace(/"/g, "&quot;");
  return `<span class="mention" data-id="${id}" data-tip="${tip}" role="link">@${id}</span>`;
}
