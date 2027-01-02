// Small Markdown subset for chat. No DOM, so bun can test it.
// Text is escaped before any tag is added. Tags never come from the input.

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// The title shows where a link goes: its text can say anything, and Crew.exe has no status bar.
const link = (href, label) =>
  `<a href="${href}" title="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;

/** @param {string} raw @param {(id: string) => string} mention */
function inline(raw, mention) {
  // Finished pieces wait here so later patterns cannot match inside them.
  const done = [];
  const keep = (html) => `\u0000${done.push(html) - 1}\u0000`;
  let s = escapeHtml(raw.replaceAll("\u0000", ""));
  s = s.replace(/`([^`]+)`/g, (_m, code) => keep(`<code>${code}</code>`));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, href) => keep(link(href, label)));
  s = s.replace(/https?:\/\/[^\s<>]*[^\s<>.,;:!?)'\]]/g, (href) => keep(link(href, href)));
  s = s.replace(/(^|[^A-Za-z0-9_/])@([A-Za-z][A-Za-z0-9-]*)/g, (full, pre, id) => {
    const html = mention(id.toLowerCase());
    return html ? pre + keep(html) : full;
  });
  s = s.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^\w*])\*([^\s*](?:[^*]*[^\s*])?)\*(?![\w*])/g, "$1<em>$2</em>");
  // a link label may hold kept code, so restore until nothing is left
  while (s.includes("\u0000")) s = s.replace(/\u0000(\d+)\u0000/g, (_m, i) => done[Number(i)] ?? "");
  return s;
}

const FENCE = /^\s*```/;
const HEADING = /^(#{1,4})\s+(.+?)\s*#*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,4})[.)]\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/** @param {string} text @param {(id: string) => string} [mention] html for a known id, or "" */
export function renderMarkdown(text, mention = () => "") {
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  const fmt = (s) => inline(s, mention);
  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(fmt).join("<br>")}</p>`);
    para = [];
  };
  /** Consumes consecutive lines that match. */
  const take = (start, pattern) => {
    const got = [];
    while (start + got.length < lines.length) {
      const m = pattern.exec(lines[start + got.length]);
      if (!m) break;
      got.push(m);
    }
    return got;
  };

  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (FENCE.test(line)) {
      flush();
      let end = i + 1;
      while (end < lines.length && !FENCE.test(lines[end])) end += 1;
      const code = escapeHtml(lines.slice(i + 1, end).join("\n"));
      out.push(`<pre class="codeblock"><code>${code}</code></pre>`);
      i = end + 1;
      continue;
    }
    if (!line.trim()) {
      flush();
      i += 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length + 2;
      out.push(`<h${level}>${fmt(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && lines[i + 1].includes("-") && TABLE_RULE.test(lines[i + 1])) {
      flush();
      const row = (tag, src) => `<tr>${cells(src).map((c) => `<${tag}>${fmt(c)}</${tag}>`).join("")}</tr>`;
      const body = take(i + 2, /^.*\|.*$/).map((m) => row("td", m[0]));
      out.push(
        `<div class="table"><table><thead>${row("th", line)}</thead><tbody>${body.join("")}</tbody></table></div>`,
      );
      i += 2 + body.length;
      continue;
    }
    const bullets = take(i, BULLET);
    if (bullets.length) {
      flush();
      out.push(`<ul>${bullets.map((m) => `<li>${fmt(m[1])}</li>`).join("")}</ul>`);
      i += bullets.length;
      continue;
    }
    const numbers = take(i, NUMBER);
    if (numbers.length) {
      flush();
      const first = Number(numbers[0][1]);
      const start = first === 1 ? "" : ` start="${first}"`;
      out.push(`<ol${start}>${numbers.map((m) => `<li>${fmt(m[2])}</li>`).join("")}</ol>`);
      i += numbers.length;
      continue;
    }
    const quotes = take(i, QUOTE);
    if (quotes.length) {
      flush();
      out.push(`<blockquote>${quotes.map((m) => fmt(m[1])).join("<br>")}</blockquote>`);
      i += quotes.length;
      continue;
    }
    para.push(line);
    i += 1;
  }
  flush();
  return out.join("");
}
