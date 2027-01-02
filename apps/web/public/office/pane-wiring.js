// Buttons and keys inside one pane.

import { api } from "./api.js";
import { openChannelSettings } from "./channel-sheet.js";
import { onComposerSubmit, onDraftInput, onDraftKeydown, queueAttachFiles } from "./composer.js";
import { decorateEl } from "./dom.js";
import { exportThread, openFilesModal } from "./files.js";
import { closeMenu, onLogContextMenu } from "./menu.js";
import { openModeSheet, syncModeChip } from "./mode.js";
import { activatePane, closeSplit, paneOpen } from "./panes.js";
import { openBotSettings } from "./person-sheet.js";
import { renderPinStrip } from "./pins.js";
import { setRailOpen } from "./rail.js";
import { startReplay } from "./replay.js";
import { applySearch, nearBottom, scrollThread } from "./scroll.js";
import { els, paneRoot, state } from "./state.js";
import { dmWith, isGuest, parseDm } from "./people.js";
import { regenerateTitle, setDraftPlaceholder } from "./thread.js";
import { addMessage } from "./turns.js";

function decoratePane(r) {
  const map = [
    [".menu-btn", "menu"],
    [".files-btn", "file"],
    [".replay-btn", "play"],
    [".export-btn", "download"],
    [".title-regen", "pencil"],
    [".settings-btn", "hash"],
    [".attach-plus", "plus"],
    [".attach-file", "file"],
    [".attach-folder", "folder"],
    [".jump-latest", "chevron"],
    [".stop", "stop"],
    [".send", "send"],
    [".pane-close", "x"],
  ];
  for (const [sel, icon] of map) decorateEl(r.querySelector(sel), icon);
}

let searchHit = 0;

export function wirePane(i) {
  const r = paneRoot(i);
  if (!r || r.dataset.wired) return;
  r.dataset.wired = "1";
  decoratePane(r);
  r.addEventListener("pointerdown", () => {
    activatePane(i);
    renderPinStrip();
    syncModeChip();
    setDraftPlaceholder();
  });
  r.querySelector(".pane-close")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    closeSplit();
  });
  r.querySelector(".settings-btn")?.addEventListener("click", () => {
    activatePane(i);
    if (state.kind === "channel") openChannelSettings();
    else if (parseDm(state.id).withHuman) openBotSettings(parseDm(state.id).b);
  });
  r.querySelector(".room-brief")?.addEventListener("click", () => {
    activatePane(i);
    if (isGuest()) return; // the sheets are for changing things
    if (state.kind === "channel") openChannelSettings();
    else openBotSettings(parseDm(state.id).b);
  });
  r.querySelector(".title-regen")?.addEventListener("click", () => {
    activatePane(i);
    regenerateTitle();
  });
  r.querySelector(".menu-btn")?.addEventListener("click", () => {
    const open = !document.querySelector(".rail")?.classList.contains("open");
    setRailOpen(open);
  });
  r.querySelector(".mode-btn")?.addEventListener("click", () => {
    activatePane(i);
    openModeSheet();
  });
  r.querySelector(".log")?.addEventListener("click", (ev) => {
    const ping = ev.target.closest(".mention");
    if (!ping) return;
    const id = ping.dataset.id;
    if (!id || id === "everyone" || id === "you") return;
    paneOpen(state.activePane, "dm", dmWith(id));
  });
  r.querySelector(".log")?.addEventListener("contextmenu", onLogContextMenu);
  r.querySelector(".draft")?.addEventListener("input", () => {
    activatePane(i);
    onDraftInput();
  });
  r.querySelector(".draft")?.addEventListener("keydown", (ev) => {
    activatePane(i);
    onDraftKeydown(ev);
  });
  const form = r.querySelector(".composer");
  form?.addEventListener("submit", onComposerSubmit);
  form?.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    form.classList.add("drop");
  });
  form?.addEventListener("dragleave", () => form.classList.remove("drop"));
  form?.addEventListener("drop", (ev) => {
    ev.preventDefault();
    form.classList.remove("drop");
    activatePane(i);
    const items = [...(ev.dataTransfer?.files ?? [])];
    if (!items.length) return;
    const folder = items.some((f) => f.webkitRelativePath);
    queueAttachFiles(items, folder);
  });
  r.querySelector(".stop")?.addEventListener("click", () => {
    activatePane(i);
    api("/api/stop", { method: "POST" }).catch((err) => {
      addMessage({ who: "error", text: String(err), kind: "error" });
    });
  });
  const filePick = r.querySelector(".draft-file-pick");
  const folderPick = r.querySelector(".draft-folder-pick");
  const plus = r.querySelector(".attach-plus");
  const menu = r.querySelector(".attach-menu");
  plus?.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    activatePane(i);
    const open = menu?.hidden !== false;
    document.querySelectorAll(".attach-menu").forEach((el) => {
      el.hidden = true;
    });
    if (menu) menu.hidden = !open ? true : false;
    if (open && menu) menu.hidden = false;
  });
  r.querySelector(".attach-file")?.addEventListener("click", () => {
    activatePane(i);
    if (menu) menu.hidden = true;
    filePick?.click();
  });
  r.querySelector(".attach-folder")?.addEventListener("click", () => {
    activatePane(i);
    if (menu) menu.hidden = true;
    folderPick?.click();
  });
  filePick?.addEventListener("change", (ev) => {
    activatePane(i);
    queueAttachFiles(ev.target.files, false);
    ev.target.value = "";
  });
  folderPick?.addEventListener("change", (ev) => {
    activatePane(i);
    queueAttachFiles(ev.target.files, true);
    ev.target.value = "";
  });
  r.querySelector(".jump-latest")?.addEventListener("click", () => {
    activatePane(i);
    if (els.jumpLatest) els.jumpLatest.hidden = true;
    scrollThread();
  });
  r.querySelector(".thread")?.addEventListener("scroll", () => {
    closeMenu();
    if (state.activePane !== i) return;
    if (nearBottom() && els.jumpLatest) els.jumpLatest.hidden = true;
  });
  r.querySelector(".search")?.addEventListener("input", () => {
    activatePane(i);
    searchHit = 0;
    applySearch();
  });
  r.querySelector(".search")?.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    activatePane(i);
    const hits = applySearch();
    if (!hits.length) return;
    searchHit = (searchHit + 1) % hits.length;
    hits.forEach((h, n) => h.classList.toggle("current", n === searchHit));
    hits[searchHit].scrollIntoView({ block: "center" });
  });
  r.querySelector(".files-btn")?.addEventListener("click", () => {
    activatePane(i);
    openFilesModal();
  });
  r.querySelector(".replay-btn")?.addEventListener("click", () => {
    activatePane(i);
    startReplay();
  });
  r.querySelector(".export-btn")?.addEventListener("click", () => {
    activatePane(i);
    exportThread();
  });
}
