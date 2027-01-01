// Tells you that someone waits for your answer while you look elsewhere (ADR-0071).

import { deskInvoke, isDesktopShell } from "./desktop.js";

const KEY = "crew.notify";
const TITLE = document.title;
const told = new Set();

/** On in Crew.exe. A browser needs your permission first, so there it starts off. */
export function noticesOn() {
  const saved = localStorage.getItem(KEY);
  return saved === null ? isDesktopShell() : saved === "1";
}

/** Returns what the setting is now: the browser can refuse. */
export async function setNotices(on) {
  let allowed = on;
  if (on && !isDesktopShell()) {
    allowed = "Notification" in window && (await Notification.requestPermission()) === "granted";
  }
  localStorage.setItem(KEY, allowed ? "1" : "0");
  return allowed;
}

function notify(id, title, body) {
  if (isDesktopShell()) {
    deskInvoke("plugin:event|emit", { event: "crew-needs-you", payload: { title, body } }).catch((err) =>
      console.warn("notify", err),
    );
    return;
  }
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  // the tag keeps two open windows from telling you twice
  const notice = new Notification(title, { body, tag: id, icon: "/favicon.svg" });
  notice.onclick = () => {
    window.focus();
    notice.close();
  };
}

/** `waiting` is every open question: `{ id, title, body }`. Each one is told once. */
export function tellWaiting(waiting) {
  document.title = waiting.length ? `(${waiting.length}) ${TITLE}` : TITLE;
  for (const { id, title, body } of waiting) {
    if (told.has(id)) continue;
    told.add(id);
    if (!document.hasFocus() && noticesOn()) notify(id, title, body);
  }
}
