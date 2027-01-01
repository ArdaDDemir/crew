// The person sheet: soul, standing orders, model, rooms.

import { api } from "./api.js";
import { lookFor, lookPicker, paintFace, paintFigure, repaintFaces } from "./faces.js";
import { iconPickers } from "./icon-picker.js";
import {
  ensureProviderModels,
  fillImplPicker,
  readImplPicker,
  syncBotFallback,
} from "./model-picker.js";
import { paneOpen } from "./panes.js";
import { renderRail } from "./rail.js";
import { fillAccountSelect } from "./settings-accounts.js";
import { clearSkillForm, renderSkills, setSkillOpenEnabled } from "./skills.js";
import { els, state } from "./state.js";
import { paintEmptyWorkspace, repaintBriefs } from "./thread.js";
import { addMessage } from "./turns.js";

export function fillBotRooms(botId, editable) {
  const box = document.getElementById("bot-rooms");
  if (!box) return;
  box.replaceChildren();
  box.classList.toggle("locked", !editable);
  const hint = document.getElementById("bot-rooms-hint");
  if (hint) hint.hidden = !!editable;
  for (const ch of state.bootstrap?.channels ?? []) {
    const row = document.createElement("div");
    row.className = "roster-row";
    row.dataset.id = ch.id;
    if ((ch.memberBotIds ?? []).includes(botId)) row.classList.add("on");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "roster-toggle";
    toggle.textContent = `#${ch.title || ch.id}`;
    if (editable) {
      toggle.onclick = () => row.classList.toggle("on");
    } else {
      toggle.disabled = true;
    }
    row.append(toggle);
    box.append(row);
  }
}

function readBotRooms() {
  return [...document.querySelectorAll("#bot-rooms .roster-row.on")].map((r) => r.dataset.id);
}

const figure = document.getElementById("bot-figure");

const botLook = lookPicker(document.getElementById("bot-look"), (look) => {
  paintFigure(figure, look);
  paintFace(document.getElementById("bot-face"), state.editBotId, document.getElementById("bot-icon").value, look);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  figure.getAnimations().forEach((a) => a.cancel());
  figure.animate([{ translate: "0 0" }, { translate: "0 -8px" }, { translate: "0 0" }], { duration: 220, easing: "ease-out" });
});

export function showLook(id) {
  const look = lookFor(id);
  botLook.set(look);
  paintFigure(figure, look);
}

export async function openBotSettings(id) {
  try {
    state.editBotId = id;
    const data = await (await api(`/api/bot/${id}`)).json();
    document.getElementById("bot-id").value = `@${id}`;
    document.getElementById("bot-icon").value = data.icon ?? "";
    iconPickers.bot?.set(data.icon ?? "");
    document.getElementById("bot-name").value = data.name ?? "";
    document.getElementById("bot-soul").value = data.soul ?? "";
    document.getElementById("bot-orders").value = data.standingOrders ?? "";
    fillImplPicker(
      document.getElementById("bot-model"),
      data.model,
      data.harness,
      "workspace default",
      data.harnessModel,
    );
    fillAccountSelect(data.harnessAccount ?? "");
    ensureProviderModels().then(() => {
      if (state.editBotId !== id) return;
      fillImplPicker(
        document.getElementById("bot-model"),
        data.model,
        data.harness,
        "workspace default",
        data.harnessModel,
      );
      syncBotFallback();
    });
    fillImplPicker(document.getElementById("bot-fallback"), data.fallbackModel, null, "workspace fallback");
    syncBotFallback();
    fillImplPicker(document.getElementById("bot-title-model"), data.titleModel, null, "Jobs Title default");
    const effortSel = document.getElementById("bot-effort");
    if (effortSel) effortSel.value = data.effort || "";
    showLook(id);
    renderSkills(data.skills ?? []);
    clearSkillForm();
    setSkillOpenEnabled(true);
    fillBotRooms(id, false);
    document.getElementById("bot-delete").hidden = false;
    state.creating = "";
    els.botModal.showModal();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

export async function deleteBot(id) {
  if (!id) return;
  if (!confirm(`Delete @${id}? Logs stay.`)) return;
  try {
    await api(`/api/bot/${id}`, { method: "DELETE" });
    els.botModal.close();
    state.bootstrap = await (await api("/api/bootstrap")).json();
    const lost = state.kind === "dm" && state.id.split("__").includes(id);
    state.editBotId = "";
    if (lost) {
      const first = state.bootstrap.channels[0];
      if (first) await paneOpen(state.activePane, "channel", first.id);
      else {
        state.id = "";
        els.log?.replaceChildren();
        renderRail();
        paintEmptyWorkspace();
      }
    } else renderRail();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}
document.getElementById("bot-cancel").onclick = () => els.botModal.close();
document.getElementById("bot-delete").onclick = () => deleteBot(state.editBotId);

document.getElementById("bot-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const id = state.editBotId;
  const impl = readImplPicker(document.getElementById("bot-model"));
  const patch = {
    icon: document.getElementById("bot-icon").value.trim(),
    name: document.getElementById("bot-name").value.trim() || id,
    soul: document.getElementById("bot-soul").value,
    standingOrders: document.getElementById("bot-orders").value,
    fallbackModel: document.getElementById("bot-fallback").value,
    titleModel: document.getElementById("bot-title-model").value,
    harness: impl.harness,
    harnessModel: impl.harness ? impl.harnessModel || "" : null,
    harnessAccount: (impl.harness && document.getElementById("bot-account").value) || null,
    effort: document.getElementById("bot-effort")?.value ?? "",
  };
  if (!impl.harness) patch.model = impl.model;
  try {
    if (state.creating === "person") {
      await api("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name: patch.name, soul: patch.soul, icon: patch.icon }),
      });
    }
    await api(`/api/bot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    state.looks = await (
      await api("/api/looks", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          botId: id,
          ...botLook.read(),
        }),
      })
    ).json();
    repaintFaces();
    if (state.creating === "person") {
      const rooms = new Set(readBotRooms());
      for (const ch of state.bootstrap?.channels ?? []) {
        const has = (ch.memberBotIds ?? []).includes(id);
        const want = rooms.has(ch.id);
        if (has === want) continue;
        const memberBotIds = want
          ? [...(ch.memberBotIds ?? []), id]
          : (ch.memberBotIds ?? []).filter((x) => x !== id);
        await api(`/api/channel/${ch.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberBotIds }),
        });
      }
    }
    els.botModal.close();
    state.creating = "";
    state.bootstrap = await (await api("/api/bootstrap")).json();
    renderRail();
    repaintBriefs();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
});
els.botModal.addEventListener("close", () => {
  if (els.skillModal.open) els.skillModal.close();
});

function fillBotSelect(select, current, blank) {
  if (!select) return;
  const bots = state.bootstrap?.bots ?? [];
  select.replaceChildren();
  const none = document.createElement("option");
  none.value = "";
  none.textContent = blank || "(none)";
  select.append(none);
  for (const b of bots) {
    const opt = document.createElement("option");
    opt.value = b.id;
    opt.textContent = b.name || b.id;
    select.append(opt);
  }
  select.value = current || "";
}
