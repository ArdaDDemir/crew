// First run: the welcome form and the tour.

import { api } from "./api.js";
import { slugify, uniqueId } from "./dom.js";
import { paneOpen } from "./panes.js";
import { renderRail } from "./rail.js";
import { state } from "./state.js";

const TOUR_STEPS = [
  {
    title: "The office",
    body: "Channels are rooms you own. Bots sit at desks inside them. Everything runs on this machine — no cloud, no server.",
  },
  {
    title: "Mentions are the engine",
    body: "A post with @coder wakes only coder. A post with no @ wakes the room's lead. Unmentioned bots wait — one turn per bot per post.",
  },
  {
    title: "The desk",
    body: "A woken bot works at its desk with its own tools — files, shell, patches — then posts a first-person account in the room. If it needs a human, it stops and asks.",
  },
  {
    title: "Direct messages",
    body: "Click a bot on the floor to open a DM. You can read every DM. Bots may DM each other when a handoff needs it.",
  },
  {
    title: "Safety rails",
    body: "supervised asks before every tool. auto-accept writes inside the project only. .env and ~/.ssh are always denied. Switch modes from the header chip.",
  },
];

export function openOnboarding() {
  const dlg = document.getElementById("onboarding");
  if (!dlg || dlg.open) return;
  if (sessionStorage.getItem("crew.onboard.skip") === "1") return;
  dlg.showModal();
}

function renderTour() {
  const step = TOUR_STEPS[state.tourStep || 0] || TOUR_STEPS[0];
  const title = document.getElementById("tour-title");
  const body = document.getElementById("tour-body");
  const dots = document.getElementById("tour-dots");
  const back = document.getElementById("tour-back");
  const next = document.getElementById("tour-next");
  if (title) title.textContent = step.title;
  if (body) body.textContent = step.body;
  if (dots) {
    dots.replaceChildren();
    TOUR_STEPS.forEach((_, i) => {
      const d = document.createElement("span");
      d.className = `tour-dot${i === (state.tourStep || 0) ? " on" : ""}`;
      dots.append(d);
    });
  }
  if (back) back.hidden = (state.tourStep || 0) === 0;
  if (next) next.textContent = (state.tourStep || 0) >= TOUR_STEPS.length - 1 ? "Done" : "Next";
}

function openTour() {
  const dlg = document.getElementById("tour-modal");
  if (!dlg) return;
  state.tourStep = 0;
  renderTour();
  if (!dlg.open) dlg.showModal();
}

function closeTour() {
  document.getElementById("tour-modal")?.close();
  localStorage.setItem("crew.tour.done", "1");
}

document.getElementById("tour-next")?.addEventListener("click", () => {
  if ((state.tourStep || 0) >= TOUR_STEPS.length - 1) closeTour();
  else {
    state.tourStep = (state.tourStep || 0) + 1;
    renderTour();
  }
});
document.getElementById("tour-back")?.addEventListener("click", () => {
  state.tourStep = Math.max(0, (state.tourStep || 0) - 1);
  renderTour();
});
document.getElementById("tour-close")?.addEventListener("click", closeTour);
document.getElementById("tour-replay")?.addEventListener("click", () => {
  document.getElementById("app-modal")?.close();
  openTour();
});
document.getElementById("onboard-skip")?.addEventListener("click", () => {
  sessionStorage.setItem("crew.onboard.skip", "1");
  document.getElementById("onboarding")?.close();
});
document.getElementById("onboard-tour")?.addEventListener("click", () => {
  document.getElementById("onboarding")?.close();
  openTour();
});
document.getElementById("onboard-form")?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const errBox = document.getElementById("onboard-error");
  if (errBox) errBox.hidden = true;
  const channelName =
    document.getElementById("onboard-channel")?.value.trim() || "General";
  const leadName = document.getElementById("onboard-lead")?.value.trim() || "Lead";
  const mateName = document.getElementById("onboard-teammate")?.value.trim() || "";
  const mode = document.getElementById("onboard-mode")?.value || "auto-accept";
  const taken = new Set((state.bootstrap?.bots ?? []).map((b) => b.id));
  const leadId = uniqueId(slugify(leadName), taken);
  taken.add(leadId);
  const bots = [{ id: leadId, name: leadName, icon: "\u{1F9ED}" }];
  if (mateName) {
    const mateId = uniqueId(slugify(mateName), taken);
    taken.add(mateId);
    bots.push({ id: mateId, name: mateName, icon: "\u{1F4BB}" });
  }
  const btn = document.getElementById("onboard-start");
  if (btn) btn.disabled = true;
  try {
    for (const bot of bots) {
      await api("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bot),
      });
    }
    const channelTaken = new Set((state.bootstrap?.channels ?? []).map((c) => c.id));
    const channelId = uniqueId(slugify(channelName), channelTaken);
    await api("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: channelId,
        title: channelName,
        memberBotIds: bots.map((b) => b.id),
        leadBotId: leadId,
        permissionMode: mode,
      }),
    });
    document.getElementById("onboarding")?.close();
    state.bootstrap = await (await api("/api/bootstrap")).json();
    renderRail();
    await paneOpen(0, "channel", channelId);
    if (localStorage.getItem("crew.tour.done") !== "1") openTour();
  } catch (err) {
    if (errBox) {
      errBox.textContent = String(err?.message || err);
      errBox.hidden = false;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
});
