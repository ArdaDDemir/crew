// Settings: OpenRouter and the CLI harnesses.

import { api } from "./api.js";
import { toast } from "./dom.js";
import {
  ensureProviderModels,
  fillImplPicker,
  readImplPicker,
  syncBotFallback,
  vendorLogo,
} from "./model-picker.js";
import { paintAccounts, refreshAccounts } from "./settings-accounts.js";
import { fillJobs } from "./settings-jobs.js";
import { fillSettingsSelects } from "./settings-models.js";
import { state } from "./state.js";

function providerFileFromCards() {
  const body = {
    openrouter: { enabled: true },
    claude: { enabled: false, binary: "" },
    codex: { enabled: false, binary: "" },
    grok: { enabled: false, binary: "" },
    opencode: { enabled: false, binary: "" },
  };
  for (const card of document.querySelectorAll("[data-harness]")) {
    const id = card.dataset.harness;
    if (!body[id]) continue;
    body[id] = {
      enabled: Boolean(card.querySelector("[data-prov-on]")?.checked),
      binary: card.querySelector("[data-prov-bin]")?.value?.trim() || "",
      customModels: [...card.querySelectorAll("[data-custom-chip]")].map((el) => el.dataset.id).filter(Boolean),
    };
  }
  return body;
}

export function paintProviderCards() {
  paintAccounts();
  const cards = state.bootstrap?.providerCards ?? [];
  const file = state.bootstrap?.providers ?? {};
  const orPill = document.getElementById("prov-openrouter-pill");
  const orStatus = document.getElementById("prov-openrouter-status");
  if (orPill) orPill.textContent = state.bootstrap?.keySet ? "Ready" : "Needs key";
  if (orStatus) {
    orStatus.textContent = state.bootstrap?.keySet
      ? "Crew engine · key saved"
      : "Crew engine · add an API key";
  }
  const orCard = document.getElementById("prov-openrouter");
  if (orCard) orCard.dataset.status = state.bootstrap?.keySet ? "ready" : "missing";
  for (const card of document.querySelectorAll("[data-harness]")) {
    const id = card.dataset.harness;
    const row = cards.find((c) => c.id === id);
    const slot = file[id] || {};
    const on = card.querySelector("[data-prov-on]");
    const bin = card.querySelector("[data-prov-bin]");
    const status = card.querySelector("[data-prov-status]");
    const pill = card.querySelector("[data-prov-pill]");
    const enabled = Boolean(row?.enabled ?? slot.enabled);
    if (on) on.checked = enabled;
    if (bin && document.activeElement !== bin) bin.value = row?.binary || slot.binary || "";
    const st = row?.status || (enabled ? "missing" : "off");
    card.dataset.status = st;
    if (enabled || card.classList.contains("open")) card.classList.add("open");
    else card.classList.remove("open");
    if (enabled) card.classList.add("open");
    if (status) {
      if (st === "ready") {
        status.textContent = [row?.version, row?.which].filter(Boolean).join(" · ") || "Ready";
      } else if (st === "installed") status.textContent = row?.version ? `Installed · ${row.version}` : "Installed — enable to use";
      else if (st === "missing") status.textContent = "Not installed";
      else status.textContent = "Off";
    }
    if (pill) {
      pill.textContent =
        st === "ready" ? "Ready" : st === "installed" ? "Installed" : st === "missing" ? "Missing" : "Off";
    }
    const mark = card.querySelector(".provider-mark");
    if (mark && !mark.dataset.ink) {
      mark.dataset.ink = "1";
      mark.replaceChildren(vendorLogo(id));
    }
    const box = card.querySelector("[data-prov-customs]");
    if (box) {
      box.replaceChildren();
      for (const mid of slot.customModels || []) {
        box.append(customModelChip(mid));
      }
    }
  }
}

function customModelChip(id) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "custom-chip";
  b.dataset.customChip = "";
  b.dataset.id = id;
  b.textContent = `${id} ×`;
  b.title = "Remove";
  return b;
}

export async function refreshProviderHealth() {
  for (const el of document.querySelectorAll("[data-prov-status]")) {
    if (el.closest("[data-harness]")?.querySelector("[data-prov-on]")?.checked) {
      /* keep */
    }
    const card = el.closest("[data-harness]");
    if (card && !card.dataset.status) el.textContent = "Checking…";
  }
  try {
    const data = await (await api("/api/providers/health")).json();
    if (Array.isArray(data.cards)) state.bootstrap.providerCards = data.cards;
    paintProviderCards();
    await refreshAccounts();
    const botModel = document.getElementById("bot-model");
    if (document.getElementById("bot-modal")?.open && botModel) {
      const cur = readImplPicker(botModel);
      fillImplPicker(botModel, cur.model, cur.harness, "workspace default");
      syncBotFallback();
    }
  } catch (err) {
    toast(String(err));
  }
}

async function persistProviders() {
  const saved = await (
    await api("/api/providers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(providerFileFromCards()),
    })
  ).json();
  state.bootstrap.providers = saved;
  state.providerModels = null;
  state.providerModelsAt = 0;
  await refreshProviderHealth();
  await ensureProviderModels();
  fillSettingsSelects();
  fillJobs();
}
document.querySelector("[data-settings-panel='providers']")?.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter" || !ev.target.matches("[data-prov-custom]")) return;
  ev.preventDefault();
  ev.target.closest("[data-harness]")?.querySelector("[data-prov-custom-add]")?.click();
});
document.querySelector("[data-settings-panel='providers']")?.addEventListener("change", (ev) => {
  if (!ev.target.closest("[data-harness]") || ev.target.closest(".accounts")) return;
  if (ev.target.matches("[data-prov-custom]")) return;
  const card = ev.target.closest("[data-harness]");
  if (ev.target.matches("[data-prov-on]") && ev.target.checked) card.classList.add("open");
  persistProviders().catch((err) => toast(String(err)));
});
document.querySelector("[data-settings-panel='providers']")?.addEventListener("click", (ev) => {
  const card = ev.target.closest("[data-harness]");
  if (ev.target.closest("[data-prov-custom-add]")) {
    if (!card) return;
    const input = card.querySelector("[data-prov-custom]");
    const box = card.querySelector("[data-prov-customs]");
    const id = input?.value?.trim();
    if (!id || !box) return;
    if (![...box.querySelectorAll("[data-custom-chip]")].some((el) => el.dataset.id === id)) {
      box.append(customModelChip(id));
    }
    input.value = "";
    persistProviders().catch((err) => toast(String(err)));
    return;
  }
  if (ev.target.closest("[data-custom-chip]")) {
    ev.target.closest("[data-custom-chip]").remove();
    persistProviders().catch((err) => toast(String(err)));
    return;
  }
  const head = ev.target.closest(".provider-head");
  if (!card || !head) return;
  if (ev.target.closest("input, label, button")) return;
  card.classList.toggle("open");
});
document.getElementById("prov-recheck")?.addEventListener("click", () => {
  refreshProviderHealth();
});
