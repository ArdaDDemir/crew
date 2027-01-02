// Settings: MCP servers. The office sends only the ends of a secret, and takes them back as "not changed".

import { api } from "./api.js";
import { toast } from "./dom.js";

let mcpDraft = [];

function emptyMcpServer() {
  return { name: "", enabled: true, command: "", args: [], env: {} };
}

function renderMcp() {
  const box = document.getElementById("mcp-list");
  if (!box) return;
  box.replaceChildren();
  if (!mcpDraft.length) {
    const p = document.createElement("p");
    p.className = "field-hint";
    p.textContent = "No servers yet. Add a stdio command (for example npx -y @modelcontextprotocol/server-filesystem .).";
    box.append(p);
    return;
  }
  mcpDraft.forEach((row, i) => {
    const card = document.createElement("article");
    card.className = "mcp-card";
    const top = document.createElement("div");
    top.className = "mcp-card-top";
    const name = document.createElement("input");
    name.placeholder = "name";
    name.value = row.name;
    name.oninput = () => {
      mcpDraft[i].name = name.value;
    };
    const on = document.createElement("label");
    on.className = "check-row";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = row.enabled !== false;
    check.onchange = () => {
      mcpDraft[i].enabled = check.checked;
    };
    on.append(check, document.createTextNode(" Enable"));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "danger";
    del.textContent = "Remove";
    del.onclick = () => {
      mcpDraft.splice(i, 1);
      renderMcp();
    };
    top.append(name, on, del);
    const cmd = document.createElement("input");
    cmd.placeholder = "command (npx, bun, python, …)";
    cmd.value = row.command || "";
    cmd.spellcheck = false;
    cmd.oninput = () => {
      mcpDraft[i].command = cmd.value;
    };
    const args = document.createElement("input");
    args.placeholder = "args, space-separated";
    args.value = Array.isArray(row.args) ? row.args.join(" ") : "";
    args.spellcheck = false;
    args.oninput = () => {
      mcpDraft[i].args = args.value.trim() ? args.value.trim().split(/\s+/) : [];
    };
    const url = document.createElement("input");
    url.placeholder = "or HTTP URL (JSON-RPC / SSE)";
    url.value = row.url || "";
    url.spellcheck = false;
    url.oninput = () => {
      mcpDraft[i].url = url.value.trim();
    };
    const env = document.createElement("textarea");
    env.rows = 2;
    env.placeholder = "env KEY=value, one per line";
    env.value = row.env
      ? Object.entries(row.env)
          .map(([k, v]) => `${k}=${v}`)
          .join("\n")
      : "";
    env.spellcheck = false;
    env.oninput = () => {
      const next = {};
      for (const line of env.value.split("\n")) {
        const cut = line.indexOf("=");
        if (cut < 1) continue;
        next[line.slice(0, cut).trim()] = line.slice(cut + 1).trim();
      }
      mcpDraft[i].env = next;
    };
    card.append(top, cmd, args, url, env);
    if (/=(\*{4}|.{4}….{4})$/m.test(env.value)) {
      const hint = document.createElement("p");
      hint.className = "field-hint";
      hint.textContent = "Of a secret you see only the ends. Leave it as it is to keep it.";
      card.append(hint);
    }
    box.append(card);
  });
}

export async function loadMcp() {
  try {
    const data = await (await api("/api/mcp")).json();
    mcpDraft = Array.isArray(data.servers) ? data.servers.map((s) => ({ ...s })) : [];
  } catch {
    mcpDraft = [];
  }
  renderMcp();
  refreshMcpTools();
}

export async function refreshMcpTools() {
  const meta = document.getElementById("mcp-tools-meta");
  if (!meta) return;
  try {
    const data = await (await api("/api/mcp/tools")).json();
    const n = Array.isArray(data.tools) ? data.tools.length : 0;
    meta.textContent = n ? `${n} tool${n === 1 ? "" : "s"} on Crew-native turns` : "No live tools (enable a server and Save).";
  } catch {
    meta.textContent = "Could not list MCP tools.";
  }
}
document.getElementById("mcp-add")?.addEventListener("click", () => {
  mcpDraft.push(emptyMcpServer());
  renderMcp();
});
document.getElementById("mcp-save")?.addEventListener("click", async () => {
  try {
    const saved = await (
      await api("/api/mcp", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servers: mcpDraft }),
      })
    ).json();
    mcpDraft = Array.isArray(saved.servers) ? saved.servers.map((s) => ({ ...s })) : mcpDraft;
    renderMcp();
    refreshMcpTools();
    toast("MCP saved.");
  } catch (err) {
    toast(String(err));
  }
});
