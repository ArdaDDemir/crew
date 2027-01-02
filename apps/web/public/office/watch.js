// Repainting when something changes outside this window.

import { api } from "./api.js";
import { syncAsks } from "./ask-card.js";
import { renderRail } from "./rail.js";
import { bindPane, state } from "./state.js";
import { openThread } from "./thread.js";
import { threadKey } from "./unread.js";

async function onWatch() {
  try {
    const prev = state.bootstrap?.posted ?? {};
    const boot = await (await api("/api/bootstrap")).json();
    state.bootstrap = boot;
    renderRail();
    syncAsks();
    if (state.running) return;
    const stay = state.activePane;
    for (let i = 0; i < 2; i++) {
      const p = state.panes[i];
      if (!p?.id) continue;
      const key = threadKey(p.kind, p.id);
      if ((boot.posted?.[key] ?? 0) !== (prev[key] ?? 0)) {
        state.activePane = i;
        bindPane(i);
        await openThread(p.kind, p.id);
      }
    }
    if (state.panes[stay]) {
      state.activePane = stay;
      bindPane(stay);
      state.kind = state.panes[stay].kind;
      state.id = state.panes[stay].id;
    }
  } catch {
    /* office still usable offline of the watch */
  }
}

const RETRY_MS = 2000;

/** Each piece that arrives says that something changed. EventSource cannot send the key, so this is a fetch. */
async function follow() {
  const reader = (await api("/api/watch")).body.getReader();
  while (!(await reader.read()).done) onWatch();
}

export async function startWatch() {
  for (;;) {
    await follow().catch(() => {
      /* the office is away, or the page is locked */
    });
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}
