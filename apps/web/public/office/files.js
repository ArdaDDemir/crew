// Changed files, and exporting a thread.

import { api } from "./api.js";
import { escapeHtml } from "./dom.js";
import { state } from "./state.js";
import { addMessage } from "./turns.js";

export function colorDiff(snippet) {
  return String(snippet)
    .split("\n")
    .map((line) => {
      const escaped = escapeHtml(line);
      if (line.startsWith("+++") || line.startsWith("---")) return escaped;
      if (line.startsWith("+")) return `<span class="diff-add">${escaped}</span>`;
      if (line.startsWith("-")) return `<span class="diff-del">${escaped}</span>`;
      return escaped;
    })
    .join("\n");
}

export async function openFilesModal(openPath = "") {
  const list = document.getElementById("files-list");
  list.replaceChildren();
  try {
    const q = new URLSearchParams({ kind: state.kind, id: state.id });
    const rows = await (await api(`/api/diff?${q}`)).json();
    if (!rows.length) {
      const empty = document.createElement("li");
      empty.className = "desk-empty";
      empty.textContent = "Nobody has opened or changed a file in this thread yet.";
      list.append(empty);
    } else {
      for (const row of rows) {
        const li = document.createElement("li");
        const details = document.createElement("details");
        details.open = row.path === openPath;
        const summary = document.createElement("summary");
        const path = document.createElement("span");
        path.className = "path";
        path.textContent = row.path;
        const meta = document.createElement("span");
        meta.className = "meta";
        const verbs = { apply_patch: "edited", read: "read", shell: "used in a command" };
        // what the disk shows happened in that turn, and someone else may have been at work too (ADR-0074)
        const what = row.tool === "disk" ? [`changed during the turn of @${row.botId}`] : [verbs[row.tool] ?? row.tool, row.botId && `by @${row.botId}`];
        meta.textContent = [...what, row.undone && "then undone by you"].filter(Boolean).join(" ");
        summary.append(path, " ", meta);
        details.append(summary);
        if (row.snippet) {
          const pre = document.createElement("pre");
          pre.className = "diff";
          pre.innerHTML = colorDiff(row.snippet);
          details.append(pre);
        }
        li.append(details);
        list.append(li);
      }
    }
    document.getElementById("files-modal").showModal();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

export async function exportThread() {
  if (!state.id) return;
  try {
    const q = new URLSearchParams({
      kind: state.kind,
      id: state.id,
      thinking: "1",
      verbose: "1",
    });
    const rows = await (await api(`/api/thread?${q}`)).json();
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${state.kind === "dm" ? "dm" : "channel"}-${state.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

document.getElementById("files-close").onclick = () =>
  document.getElementById("files-modal").close();
