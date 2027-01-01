// Following the newest message, and search in a room.

import { els } from "./state.js";

export function nearBottom() {
  const el = els.thread;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}

export function scrollThread() {
  const el = els.thread;
  if (!el) return;
  el.scrollTop = el.scrollHeight;
  requestAnimationFrame(() => {
    el.scrollTop = el.scrollHeight;
  });
}

export function pinBottom() {
  const jump = els.jumpLatest;
  if (els.log?.querySelector(".thread-empty")) {
    els.thread.scrollTop = 0;
    if (jump) jump.hidden = true;
    return;
  }
  if (!nearBottom() && els.thread?.scrollTop > 0) {
    if (jump) jump.hidden = false;
    return;
  }
  if (jump) jump.hidden = true;
  scrollThread();
  requestAnimationFrame(scrollThread);
}

export function applySearch() {
  const q = (els.search?.value || "").trim().toLowerCase();
  const msgs = [...(els.log?.querySelectorAll(".msg") ?? [])];
  const hits = [];
  for (const m of msgs) {
    const text = (m.querySelector(".copy")?.dataset.raw || m.textContent || "").toLowerCase();
    const match = !q || text.includes(q);
    m.classList.toggle("miss", Boolean(q) && !match);
    m.classList.toggle("hit", Boolean(q) && match);
    m.classList.remove("current");
    if (q && match) hits.push(m);
  }
  return hits;
}
