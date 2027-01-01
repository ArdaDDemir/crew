import { expect, test } from "bun:test";
import { renderMarkdown } from "../public/markdown.js";

const md = (text: string) =>
  renderMarkdown(text, (id: string) => (id === "coder" ? `<b data-id="${id}">@${id}</b>` : ""));

test("paragraphs, and a single newline is a line break", () => {
  expect(md("one\ntwo\n\nthree")).toBe("<p>one<br>two</p><p>three</p>");
});

test("lists, with the lines around them kept as paragraphs", () => {
  expect(md("Did:\n- a\n- b\n\n1. x\n2. y\nend")).toBe(
    "<p>Did:</p><ul><li>a</li><li>b</li></ul><ol><li>x</li><li>y</li></ol><p>end</p>",
  );
});

test("an ordered list keeps the number it starts on", () => {
  expect(md("3. c\n4. d")).toBe('<ol start="3"><li>c</li><li>d</li></ol>');
});

test("headings stay below the room title", () => {
  expect(md("# Big\n### Small")).toBe("<h3>Big</h3><h5>Small</h5>");
});

test("inline code, bold, italic", () => {
  expect(md("**bold** and *it* and `a*b*c`")).toBe(
    "<p><strong>bold</strong> and <em>it</em> and <code>a*b*c</code></p>",
  );
  expect(md("2 * 3 * 4 and snake_case_name")).toBe("<p>2 * 3 * 4 and snake_case_name</p>");
});

test("fenced code is literal, even when the fence never closes", () => {
  expect(md("```ts\nconst a = `@coder`;\n- no\n```")).toBe(
    '<pre class="codeblock"><code>const a = `@coder`;\n- no</code></pre>',
  );
  expect(md("```\nstill streaming")).toBe('<pre class="codeblock"><code>still streaming</code></pre>');
});

test("mentions resolve through the caller, never inside code or an email", () => {
  expect(md("ask @coder")).toBe('<p>ask <b data-id="coder">@coder</b></p>');
  expect(md("`@coder` x@coder @nobody")).toBe("<p><code>@coder</code> x@coder @nobody</p>");
});

test("tables", () => {
  expect(md("| a | b |\n|---|:-:|\n| 1 | `2` |")).toBe(
    '<div class="table"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td><code>2</code></td></tr></tbody></table></div>',
  );
});

test("links open outside and only over http", () => {
  expect(md("[site](https://a.dev/x?a=1&b=2)")).toBe(
    '<p><a href="https://a.dev/x?a=1&amp;b=2" title="https://a.dev/x?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">site</a></p>',
  );
  expect(md("see https://a.dev/b_c_d.")).toBe(
    '<p>see <a href="https://a.dev/b_c_d" title="https://a.dev/b_c_d" target="_blank" rel="noopener noreferrer">https://a.dev/b_c_d</a>.</p>',
  );
  expect(md("[x](javascript:alert(1))")).not.toContain("<a");
});

test("model output cannot inject markup", () => {
  for (const attack of [
    "<img src=x onerror=alert(1)>",
    '[a](https://x.dev/"onmouseover="alert(1))',
    "```\n</code></pre><script>1</script>\n```",
    "`<script>`",
    "| <script> |\n|---|\n| <b> |",
    "\u00000\u0000",
  ]) {
    const html = md(attack);
    expect(html).not.toMatch(/<(img|script|b)\b/);
    expect(html).not.toMatch(/"\s*onmouseover/);
  }
});
