// The small "?" tips.

import { closeMenu } from "./menu.js";

const helpTip = document.createElement("div");
helpTip.className = "help-tip";
helpTip.id = "help-tip";
helpTip.setAttribute("role", "tooltip");
helpTip.setAttribute("popover", "manual");
document.body.append(helpTip);

let helpBtn = null;

let helpTimer = 0;

let helpArmed = true;

function hideHelpTip() {
  clearTimeout(helpTimer);
  helpTimer = 0;
  helpBtn = null;
  if (helpTip.matches(":popover-open")) {
    try {
      helpTip.hidePopover();
    } catch {
      /* ignore */
    }
  }
}

function freezeHelp() {
  helpArmed = false;
  hideHelpTip();
  const ae = document.activeElement;
  if (ae?.classList?.contains("help")) ae.blur();
}

function placeHelpTip(btn) {
  const tip = btn.dataset.tip;
  if (!tip) return;
  helpTip.textContent = tip;
  try {
    if (!helpTip.matches(":popover-open")) helpTip.showPopover();
  } catch {
    return;
  }
  const r = btn.getBoundingClientRect();
  const pad = 8;
  const tw = helpTip.offsetWidth;
  const th = helpTip.offsetHeight;
  let left = r.left;
  let top = r.bottom + 6;
  if (left + tw > innerWidth - pad) left = innerWidth - tw - pad;
  if (left < pad) left = pad;
  if (top + th > innerHeight - pad) top = r.top - th - 6;
  if (top < pad) top = pad;
  helpTip.style.left = `${Math.round(left)}px`;
  helpTip.style.top = `${Math.round(top)}px`;
}

document.addEventListener(
  "pointermove",
  (ev) => {
    const was = helpArmed;
    helpArmed = true;
    if (was) return;
    const btn = ev.target.closest?.(".help");
    if (btn) {
      helpBtn = btn;
      placeHelpTip(btn);
    }
  },
  { passive: true },
);

document.addEventListener("pointerover", (ev) => {
  if (!helpArmed) return;
  const btn = ev.target.closest?.(".help");
  if (!btn || btn === helpBtn) return;
  helpBtn = btn;
  clearTimeout(helpTimer);
  helpTimer = setTimeout(() => {
    if (helpArmed && helpBtn === btn) placeHelpTip(btn);
  }, 60);
});

document.addEventListener("pointerout", (ev) => {
  const btn = ev.target.closest?.(".help");
  if (!btn || btn.contains(ev.relatedTarget)) return;
  if (helpBtn === btn) hideHelpTip();
});

document.addEventListener(
  "scroll",
  () => {
    if (helpBtn) hideHelpTip();
  },
  true,
);

document.querySelectorAll(".help").forEach((b) => {
  b.tabIndex = -1;
});

document.querySelectorAll("dialog").forEach((dlg) => {
  dlg.addEventListener("close", hideHelpTip);
  const show = dlg.showModal.bind(dlg);
  dlg.showModal = function showModalQuiet() {
    freezeHelp();
    closeMenu();
    const ret = show();
    dlg.querySelector("form")?.scrollTo(0, 0);
    queueMicrotask(freezeHelp);
    setTimeout(freezeHelp, 0);
    return ret;
  };
});
