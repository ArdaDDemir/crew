// How full the context is, and compacting it.

import { call } from "./api.js";
import { toast } from "./dom.js";
import { isGuest } from "./people.js";
import { paneRoot, state } from "./state.js";
import { postedOf } from "./unread.js";

function autoCompactKey(kind, id) {
  return `crew.autoCompact:${kind}:${id}`;
}

export async function renderContextChip() {
  const keep = Number(state.bootstrap?.keep) || 80;
  for (const i of [0, 1]) {
    const pane = state.panes?.[i];
    const el = paneRoot(i)?.querySelector(".context-chip");
    if (!el) continue;
    if (!pane?.id) {
      el.textContent = `0/${keep}`;
      continue;
    }
    try {
      const q = new URLSearchParams({ kind: pane.kind, id: pane.id });
      const meta = await (await call(`/api/compact-status?${q}`)).json();
      const posted = Number(meta.posted) || postedOf(pane.kind, pane.id);
      const k = Number(meta.keep) || keep;
      el.textContent = meta.hasSummary ? `${posted}/${k} · compacted` : `${posted}/${k}`;
      el.title = `${posted} messages here. The last ${k} go into the prompt.`;
      el.hidden = posted < k / 2 && !meta.hasSummary;
    } catch {
      el.textContent = `${postedOf(pane.kind, pane.id)}/${keep}`;
    }
  }
}

export async function maybeAutoCompact(kind, id) {
  if (!kind || !id || isGuest()) return;
  if (state.bootstrap?.autoCompact === false) return;
  const keep = Number(state.bootstrap?.keep) || 80;
  const posted = postedOf(kind, id);
  if (!(posted > keep * 0.7)) return;
  const flag = autoCompactKey(kind, id);
  try {
    if (sessionStorage.getItem(flag)) return;
  } catch {
    return;
  }
  try {
    const res = await call("/api/compact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id }),
    });
    try {
      sessionStorage.setItem(flag, "1");
    } catch {
      /* quota */
    }
    if (res.ok) await renderContextChip();
  } catch {
    try {
      sessionStorage.setItem(flag, "1");
    } catch {
      /* quota */
    }
  }
}

export async function runCompact() {
  if (!state.id) {
    toast("Compact is not ready yet.");
    return;
  }
  try {
    const res = await call("/api/compact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: state.kind, id: state.id }),
    });
    if (res.ok) {
      try {
        sessionStorage.setItem(autoCompactKey(state.kind, state.id), "1");
      } catch {
        /* quota */
      }
      toast("Compacted.");
      await renderContextChip();
      return;
    }
    if (res.status === 400 || res.status === 404 || !res.ok) {
      toast("Compact is not ready yet.");
    }
  } catch {
    toast("Compact is not ready yet.");
  }
}
