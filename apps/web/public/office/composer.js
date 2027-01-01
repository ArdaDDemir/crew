// Writing and sending a message, and reading the run back.

import { api, connectionLostMessage } from "./api.js";
import { dropAsks, showAsk } from "./ask-card.js";
import { maybeAutoCompact, renderContextChip } from "./context.js";
import { ico, toast } from "./dom.js";
import { floorGame } from "./floor.js";
import { clearFloorHold } from "./floor.js";
import { syncModeChip } from "./mode.js";
import { hidePalette, pathPending, renderPalette } from "./palette.js";
import { isWatchingDm } from "./people.js";
import { renderRail } from "./rail.js";
import { addWorkingChip, queueDraft, setActivity, setRunning } from "./run.js";
import { pinBottom } from "./scroll.js";
import { runSlash } from "./slash.js";
import {
  bindPane,
  currentChannel,
  currentDm,
  currentPermissionMode,
  els,
  paneAttach,
  state,
} from "./state.js";
import { paneLoads } from "./thread.js";
import { askTrust } from "./trust.js";
import {
  addMessage,
  appendAccount,
  appendReceipt,
  appendStatus,
  appendThinking,
  appendTool,
  ensureTurn,
  sealAllTurns,
  sealTurn,
} from "./turns.js";
import { markRead } from "./unread.js";

export function onDraftInput() {
  if (!els.draft) return;
  els.draft.style.height = "auto";
  els.draft.style.height = `${Math.min(els.draft.scrollHeight, 160)}px`;
  renderPalette();
}

export function onDraftKeydown(ev) {
  if (!els.draft) return;
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === "Escape") {
    hidePalette();
    if (state.floorHold) {
      clearFloorHold();
      return;
    }
    if (state.running) api("/api/stop", { method: "POST" }).catch(() => {});
    return;
  }
  if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && els.palette && !els.palette.hidden) {
    const buttons = [...els.palette.querySelectorAll("button")];
    if (!buttons.length) return;
    ev.preventDefault();
    const i = buttons.findIndex((b) => b.classList.contains("on"));
    const next =
      ev.key === "ArrowDown"
        ? (i + 1) % buttons.length
        : i <= 0
          ? buttons.length - 1
          : i - 1;
    for (const b of buttons) b.classList.remove("on");
    buttons[next].classList.add("on");
    buttons[next].scrollIntoView({ block: "nearest" });
    return;
  }
  if (ev.key === "Tab" && ev.shiftKey) {
    ev.preventDefault();
    const order = ["supervised", "auto-accept", "auto", "full-access"];
    if (state.kind !== "channel" && state.kind !== "dm") return;
    const current = currentPermissionMode();
    const next = order[(order.indexOf(current) + 1) % order.length];
    api("/api/mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: state.id, mode: next }),
    }).then(() => {
      const ch = currentChannel();
      if (ch) ch.permissionMode = next;
      const dm = currentDm();
      if (dm) dm.permissionMode = next;
      syncModeChip();
    });
    return;
  }
  if (ev.key === "Enter" && !ev.shiftKey) {
    const pick = els.palette && !els.palette.hidden && els.palette.querySelector("button.on");
    if (pick) {
      ev.preventDefault();
      pick.click();
      return;
    }
    if (pathPending) {
      ev.preventDefault();
      return;
    }
    ev.preventDefault();
    const t = els.draft.value.trim();
    if (t.startsWith("/") && !t.includes(" ")) {
      runSlash(t.slice(1));
      return;
    }
    els.form?.requestSubmit();
  }
}

function bufB64(bytes) {
  const chunk = 0x8000;
  let bin = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function renderAttachChips() {
  const list = els.attachChips;
  if (!list) return;
  const items = paneAttach[state.activePane] ?? [];
  list.replaceChildren();
  list.hidden = items.length === 0;
  for (const item of items) {
    const li = document.createElement("li");
    const t = document.createElement("span");
    t.textContent = item.label;
    const x = document.createElement("button");
    x.type = "button";
    x.append(ico("x"));
    x.setAttribute("aria-label", "Remove file");
    x.onclick = () => {
      paneAttach[state.activePane] = (paneAttach[state.activePane] ?? []).filter(
        (q) => q !== item,
      );
      renderAttachChips();
    };
    li.append(t, x);
    list.append(li);
  }
}

export function queueAttachFiles(fileList, folder) {
  const i = state.activePane === 1 ? 1 : 0;
  if (!paneAttach[i]) paneAttach[i] = [];
  for (const f of fileList ?? []) {
    const rel = folder
      ? String(f.webkitRelativePath || f.name).replace(/\\/g, "/")
      : f.name;
    if (!rel) continue;
    if (paneAttach[i].some((a) => a.label === rel && a.file)) continue;
    paneAttach[i].push({ label: rel, file: f, rel });
  }
  renderAttachChips();
}

async function attachFiles(uploads) {
  if (!uploads.length) return [];
  const files = [];
  for (const u of uploads) {
    const buf = new Uint8Array(await u.file.arrayBuffer());
    files.push({ path: u.rel || u.file.name, content: bufB64(buf) });
  }
  const data = await (
    await api("/api/attach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files }),
    })
  ).json();
  if (data.error) throw new Error(data.error);
  return { paths: data.paths ?? [], captions: data.captions ?? {} };
}

export async function onComposerSubmit(ev) {
  ev.preventDefault();
  const pane = ev.currentTarget.closest(".pane");
  const idx = Number(pane?.dataset.pane) === 1 ? 1 : 0;
  // The room's history replaces the log when it arrives, so a message sent now would be wiped.
  await paneLoads[idx]?.catch(() => {});
  if (state.running && idx !== state.runPane) {
    toast("Wait for the current run to finish.");
    return;
  }
  state.activePane = idx;
  state.runPane = idx;
  bindPane(idx);
  const paneState = state.panes[idx];
  if (paneState) {
    state.kind = paneState.kind;
    state.id = paneState.id;
  }
  let text = els.draft?.value.trim() ?? "";
  if (!state.id) return;
  if (state.running) {
    if (text) queueDraft(idx, text);
    return;
  }
  const pending = [...(paneAttach[idx] ?? [])];
  if (state.kind === "dm" && isWatchingDm(state.id)) return;
  if (askTrust()) return; // the draft stays
  hidePalette();
  try {
    const attached = await attachFiles(pending.filter((a) => a.file));
    const paths = attached.paths ?? [];
    const captions = attached.captions ?? {};
    const imageLines = paths
      .filter((p) => captions[p])
      .map((p) => `[image ${p}: ${captions[p]}]`);
    if (imageLines.length) {
      text = text ? `${imageLines.join("\n")}\n\n${text}` : imageLines.join("\n");
    }
    if (paths.length) {
      const block = ["Attached:", ...paths.map((p) => `- ${p}`)].join("\n");
      text = text ? `${text}\n\n${block}` : block;
    }
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
    return;
  }
  if (!text) return;
  paneAttach[idx] = [];
  renderAttachChips();
  state.lastPrompt = text;
  if (els.send) els.send.disabled = true;
  addMessage({ who: "you", text });
  floorGame?.say("you", text);
  if (els.draft) {
    els.draft.value = "";
    els.draft.style.height = "auto";
  }
  const runKind = state.kind;
  const runId = state.id;
  /** False while you look at another room: its rows are in the log and load when you return. */
  const inView = () => {
    const pane = state.panes[state.runPane];
    return pane?.kind === runKind && pane.id === runId;
  };
  let workingEl = null;
  try {
      setRunning(true);
      workingEl = addWorkingChip("Working…");
      const res = await api("/api/say", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          runKind === "dm"
            ? { kind: "dm", id: runId, text, thinking: true, verbose: true }
            : { channelId: runId, text, thinking: true, verbose: true },
        ),
      });
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const row = JSON.parse(line);
          bindPane(state.runPane);
          if (!inView() && row.type !== "ask" && row.type !== "done") continue;
          if (row.type === "status") {
            const start = /^([a-z0-9-]+) → (fallback )?(.+)$/.exec(String(row.message));
            if (start) {
              workingEl?.remove();
              workingEl = null;
              const [, who, fallback, model] = start;
              ensureTurn(who).li.querySelector(".who").title = model;
              setActivity(who, fallback ? `Switching to ${model}` : "Starting");
            } else {
              appendStatus(row.message);
            }
          } else if (row.type === "text") {
            workingEl?.remove();
            workingEl = null;
            appendAccount(row.botId, row.text, false);
          } else if (row.type === "thinking") {
            appendThinking(row.botId, row.text);
          } else if (row.type === "tool") {
            workingEl?.remove();
            workingEl = null;
            appendTool(row.botId, row.name, row.args, row.output, row.shot);
          } else if (row.type === "receipt") {
            appendReceipt(row);
          } else if (row.type === "settled") {
            sealTurn(row.botId);
            setActivity(row.botId, null);
          } else if (row.type === "ask") {
            showAsk(row, runKind, runId);
          } else if (row.type === "error") {
            workingEl?.remove();
            workingEl = null;
            addMessage({
              who: `@${row.botId ?? "engine"}`,
              botId: row.botId,
              text: row.message,
              kind: "error",
            });
          } else if (row.type === "done") {
            workingEl?.remove();
            workingEl = null;
            if (row.ignored?.text && inView()) appendStatus(row.ignored.text);
            if (row.held?.text && inView()) appendStatus(row.held.text);
            sealAllTurns();
            state.bootstrap = await (await api("/api/bootstrap")).json();
            if (inView()) markRead(runKind, runId);
            renderRail();
            await maybeAutoCompact(runKind, runId);
            await renderContextChip();
          }
        }
      }
  } catch (err) {
    bindPane(state.runPane);
    workingEl?.remove();
    workingEl = null;
    addMessage({ who: "error", text: connectionLostMessage(err), kind: "error" });
  }
  workingEl?.remove();
  workingEl = null;
  sealAllTurns();
  dropAsks(runKind, runId);
  setRunning(false);
  bindPane(state.runPane);
  if (els.send) els.send.disabled = false;
  pinBottom();
  els.draft?.focus();
}
