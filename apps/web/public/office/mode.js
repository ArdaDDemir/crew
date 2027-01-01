// Permission modes: the chip and its sheet.

import { api } from "./api.js";
import { isGuest } from "./people.js";
import { currentChannel, currentDm, currentPermissionMode, els, state } from "./state.js";
import { addMessage } from "./turns.js";

export function syncModeChip() {
  if (!els.modeBtn) return;
  const on = state.kind === "channel" || state.kind === "dm";
  els.modeBtn.textContent = currentPermissionMode();
  els.modeBtn.disabled = !on || !state.id || isGuest();
}

document.getElementById("mode-close").onclick = () => els.modeModal.close();
document.getElementById("mode-list").addEventListener("click", async (ev) => {
  const btn = ev.target.closest("[data-mode]");
  if (!btn || (state.kind !== "channel" && state.kind !== "dm")) return;
  const mode = btn.dataset.mode;
  try {
    await api("/api/mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: state.id, mode }),
    });
    const ch = currentChannel();
    if (ch) ch.permissionMode = mode;
    const dm = currentDm();
    if (dm) dm.permissionMode = mode;
    syncModeChip();
    els.modeModal.close();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
});

export function openModeSheet() {
  if (els.modeBtn?.disabled) return;
  const current = currentPermissionMode();
  for (const btn of document.querySelectorAll("#mode-list [data-mode]")) {
    btn.classList.toggle("on", btn.dataset.mode === current);
  }
  els.modeModal.showModal();
}
