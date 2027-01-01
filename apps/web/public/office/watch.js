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

export function startWatch() {
  const es = new EventSource("/api/watch");
  es.onmessage = () => {
    onWatch();
  };
  es.onerror = () => {
    /* EventSource retries */
  };
}
