// The Crew.exe title bar.

import { state } from "./state.js";

export function isDesktopShell() {
  return Boolean(window.__CREW_DESKTOP__ || window.__TAURI_INTERNALS__ || window.__TAURI__);
}

export function deskInvoke(cmd, payload) {
  const fn = window.__TAURI_INTERNALS__?.invoke;
  if (!fn) return Promise.reject(new Error("no tauri"));
  return fn(cmd, payload || {});
}

async function windowCall(kind) {
  try {
    if (kind === "close") return await deskInvoke("plugin:window|close");
    if (kind === "minimize") return await deskInvoke("plugin:window|minimize");
    if (kind === "toggle") return await deskInvoke("plugin:window|toggle_maximize");
    if (kind === "openProject") {
      return await deskInvoke("plugin:event|emit", { event: "crew-open-project", payload: null });
    }
  } catch (err) {
    console.warn("window", kind, err);
  }
}

export function fillAppTop() {
  const cwd = document.getElementById("app-cwd");
  if (cwd) {
    const path = String(state.bootstrap?.cwd || "").trim();
    cwd.textContent = path;
    cwd.title = path || "Project folder";
  }
  const desk = isDesktopShell();
  document.documentElement.classList.toggle("is-desktop", desk);
  const closeBtn = document.getElementById("win-close");
  if (closeBtn) closeBtn.title = desk ? "Hide to tray" : "Close";
  const open = document.getElementById("win-open-project");
  const btns = document.getElementById("win-btns");
  if (open) open.hidden = !desk;
  if (btns) btns.hidden = !desk;
}
document.getElementById("app-top")?.addEventListener("dblclick", (ev) => {
  if (ev.target.closest("button, input, label")) return;
  if (isDesktopShell()) windowCall("toggle");
});
document.getElementById("win-min")?.addEventListener("click", () => windowCall("minimize"));
document.getElementById("win-max")?.addEventListener("click", () => windowCall("toggle"));
document.getElementById("win-close")?.addEventListener("click", () => windowCall("close"));
document.getElementById("win-open-project")?.addEventListener("click", () => {
  windowCall("openProject");
});
