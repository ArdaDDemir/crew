// Slash commands.

import { api, call } from "./api.js";
import { openCreate } from "./channel-sheet.js";
import { runCompact } from "./context.js";
import { toast } from "./dom.js";
import { exportThread, openFilesModal } from "./files.js";
import { openModeSheet } from "./mode.js";
import { hidePalette } from "./palette.js";
import { parseDm } from "./people.js";
import { newPersonChat } from "./rail.js";
import { startReplay } from "./replay.js";
import { openAppSettings } from "./settings.js";
import { els, state } from "./state.js";
import { paintEmptyThread } from "./thread.js";
import { resetTurns } from "./turns.js";
import { postedOf, setClearedNow } from "./unread.js";

export const SLASH_CMDS = [
  { id: "help", hint: "list commands" },
  { id: "clear", hint: "hide older messages (logs stay)" },
  { id: "compact", hint: "summarize context (keeps the log)" },
  { id: "stop", hint: "stop this run" },
  { id: "mode", hint: "permission mode" },
  { id: "model", hint: "default model" },
  { id: "status", hint: "window and counts" },
  { id: "diff", hint: "files in this thread" },
  { id: "replay", hint: "watch the last job again" },
  { id: "export", hint: "download JSON" },
  { id: "new", hint: "new chat with this person" },
  { id: "retry", hint: "resend last message" },
  { id: "new-person", hint: "create a bot" },
  { id: "new-channel", hint: "create a channel" },
  { id: "settings", hint: "OpenRouter and models" },
];

function openSlashHelp() {
  const list = document.getElementById("slash-help-list");
  const dlg = document.getElementById("slash-help");
  if (list) {
    list.replaceChildren();
    for (const c of SLASH_CMDS) {
      const li = document.createElement("li");
      const cmd = document.createElement("code");
      cmd.textContent = `/${c.id}`;
      li.append(cmd, ` — ${c.hint}`);
      list.append(li);
    }
  }
  dlg?.showModal();
}

async function showStatus() {
  const keep = Number(state.bootstrap?.keep) || 80;
  const posted = postedOf(state.kind, state.id);
  let compacted = "never";
  if (state.id) {
    try {
      const q = new URLSearchParams({ kind: state.kind, id: state.id });
      const meta = await (await call(`/api/compact-status?${q}`)).json();
      if (meta.lastCompactAt) compacted = meta.lastCompactAt;
    } catch {
      /* compact-status is optional for older engines */
    }
  }
  toast(`window ${keep} · posted ${posted} · compacted: ${compacted}`);
}

export function runSlash(id) {
  hidePalette();
  if (id === "retry" && state.running && state.activePane !== state.runPane) {
    toast("Wait for the current run to finish.");
    return;
  }
  if (els.draft) els.draft.value = "";
  if (id === "help") {
    openSlashHelp();
    return;
  }
  if (id === "stop") {
    api("/api/stop", { method: "POST" }).catch(() => {});
    return;
  }
  if (id === "clear") {
    setClearedNow();
    els.log.replaceChildren();
    resetTurns();
    paintEmptyThread();
    return;
  }
  if (id === "compact") {
    runCompact();
    return;
  }
  if (id === "mode") {
    openModeSheet();
    return;
  }
  if (id === "model") return openAppSettings();
  if (id === "status") {
    showStatus();
    return;
  }
  if (id === "diff") {
    openFilesModal();
    return;
  }
  if (id === "replay") {
    startReplay();
    return;
  }
  if (id === "export") {
    exportThread();
    return;
  }
  if (id === "new") {
    if (state.kind === "dm" && parseDm(state.id).withHuman) {
      newPersonChat(parseDm(state.id).b).catch((err) => toast(String(err)));
      return;
    }
    toast("New chat is for Direct messages.");
    return;
  }
  if (id === "retry" && state.lastPrompt) {
    els.draft.value = state.lastPrompt;
    els.form.requestSubmit();
    return;
  }
  if (id === "new-person") return openCreate("person");
  if (id === "new-channel") return openCreate("channel");
  if (id === "settings") return openAppSettings();
}
