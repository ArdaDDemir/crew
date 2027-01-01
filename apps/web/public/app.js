// Crew office: loads every part of the page, then starts it.

import { api } from "./office/api.js";
import { fillAppTop } from "./office/desktop.js";
import { decorateChrome } from "./office/dom.js";
import { wireDrag, wireRailPull, wireSplitHandle } from "./office/drag.js";
import { paintWhoChip } from "./office/invites.js";
import { refreshLooks } from "./office/looks.js";
import { isGuest } from "./office/people.js";
import { openOnboarding } from "./office/onboarding.js";
import { wirePane } from "./office/pane-wiring.js";
import { applyDesk, markActivePane, paneOpen, restoreSplit } from "./office/panes.js";
import { renderRail } from "./office/rail.js";
import { syncRunButton } from "./office/run.js";
import { bindPane, state } from "./office/state.js";
import { paintEmptyWorkspace } from "./office/thread.js";
import { askTrust } from "./office/trust.js";
import { addMessage } from "./office/turns.js";
import { checkForUpdateQuietly } from "./office/updates.js";
import { startWatch } from "./office/watch.js";
import "./office/help.js";
import "./office/jump.js";

bindPane(0);
markActivePane(0);

document.addEventListener(
  "click",
  (ev) => {
    const btn = ev.target.closest("[data-close]");
    if (btn) {
      const dlg = btn.closest("dialog");
      if (dlg) {
        ev.preventDefault();
        ev.stopPropagation();
        dlg.close();
      }
      return;
    }
    if (ev.target instanceof HTMLDialogElement && ev.target.tagName === "DIALOG") {
      ev.target.close();
    }
  },
  true,
);

async function boot() {
  state.bootstrap = await (await api("/api/bootstrap")).json();
  paintWhoChip();
  await refreshLooks();
  fillAppTop();
  applyDesk();
  renderRail();
  const first = state.bootstrap.channels[0];
  if (first) await paneOpen(0, "channel", first.id);
  else {
    paintEmptyWorkspace();
    if (!isGuest()) openOnboarding();
  }
  await restoreSplit();
  askTrust();
  startWatch();
  if (!isGuest()) void checkForUpdateQuietly();
}

decorateChrome();
wirePane(0);
wirePane(1);
wireDrag();
wireRailPull();
wireSplitHandle();
boot().catch((err) => {
  addMessage({ who: "error", text: String(err), kind: "error" });
});

document.querySelectorAll(".draft").forEach((el) => {
  el.addEventListener("input", () => {
    if (state.running) syncRunButton();
  });
});
