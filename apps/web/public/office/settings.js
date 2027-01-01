// The Settings sheet.

import { api } from "./api.js";
import { toast } from "./dom.js";
import { loadInvites } from "./invites.js";
import { closeModelPickers, ensureProviderModels, readImplPicker } from "./model-picker.js";
import { fillJobs } from "./settings-jobs.js";
import { loadMcp, refreshMcpTools } from "./settings-mcp.js";
import { fillSettingsSelects, loadCatalog, renderAllowedChips } from "./settings-models.js";
import { openCard, paintProviderCards, refreshProviderHealth } from "./settings-providers.js";
import { noticesOn, setNotices } from "./notify.js";
import { els, state } from "./state.js";
import { addMessage } from "./turns.js";

async function renderAlways() {
  const list = document.getElementById("always-list");
  if (!list) return;
  try {
    const data = await (await api("/api/permissions")).json();
    list.replaceChildren();
    const rules = data.rules ?? [];
    if (!rules.length) {
      const empty = document.createElement("li");
      empty.className = "desk-empty";
      empty.textContent = "No always rules.";
      list.append(empty);
      return;
    }
    for (const r of rules) {
      const li = document.createElement("li");
      li.className = "skill-card";
      li.style.cursor = "default";
      const name = document.createElement("strong");
      name.textContent = r.tool;
      const desc = document.createElement("span");
      desc.textContent = r.key;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "ghost";
      del.textContent = "Remove";
      del.onclick = async () => {
        const q = new URLSearchParams({ tool: r.tool, key: r.key });
        await api(`/api/permissions?${q}`, { method: "DELETE" });
        await renderAlways();
      };
      li.append(name, desc, del);
      list.append(li);
    }
  } catch (err) {
    list.textContent = String(err);
  }
}

function switchSettingsTab(name) {
  const tab = name || "general";
  closeModelPickers();
  for (const btn of document.querySelectorAll("[data-settings-tab]")) {
    btn.classList.toggle("on", btn.dataset.settingsTab === tab);
  }
  for (const panel of document.querySelectorAll("[data-settings-panel]")) {
    panel.hidden = panel.dataset.settingsPanel !== tab;
  }
}

export async function openAppSettings() {
  document.getElementById("app-key-meta").textContent = state.bootstrap.keySet
    ? `saved ${state.bootstrap.key}`
    : "not set";
  document.getElementById("app-key").value = "";
  fillSettingsSelects();
  document.getElementById("app-notify").checked = noticesOn();
  renderAllowedChips();
  fillJobs();
  loadMcp();
  renderAlways();
  paintProviderCards();
  refreshProviderHealth();
  ensureProviderModels().then(() => {
    fillSettingsSelects();
    fillJobs();
  });
  switchSettingsTab("general");
  openCard(document.getElementById("prov-openrouter"), !state.bootstrap.keySet);
  const once = document.getElementById("invite-once");
  if (once) {
    once.hidden = true;
    once.textContent = "";
  }
  loadInvites();
  els.appModal.showModal();
  document.getElementById("model-search").value = "";
  loadCatalog("");
}

els.appSettings.addEventListener("click", () => openAppSettings());
document.getElementById("settings-tabs")?.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-settings-tab]");
  if (!btn) return;
  switchSettingsTab(btn.dataset.settingsTab);
  if (btn.dataset.settingsTab === "mcp") refreshMcpTools();
});
document.getElementById("app-close").onclick = () => els.appModal.close();
document.getElementById("app-form").addEventListener("submit", (ev) => ev.preventDefault());
document.getElementById("app-key-save").addEventListener("click", async () => {
  const apiKey = document.getElementById("app-key").value.trim();
  if (!apiKey) return;
  try {
    const res = await (
      await api("/api/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      })
    ).json();
    state.bootstrap.key = res.key;
    state.bootstrap.keySet = true;
    document.getElementById("app-key").value = "";
    document.getElementById("app-key-meta").textContent = `saved ${res.key}`;
    loadCatalog(document.getElementById("model-search").value);
  } catch (err) {
    document.getElementById("app-key-meta").textContent = String(err);
  }
});
document.getElementById("app-default-model").addEventListener("change", async (ev) => {
  const impl = readImplPicker(ev.target);
  if (!impl.harness && !impl.model) return;
  const res = await (
    await api("/api/model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: impl.model,
        harness: impl.harness,
        harnessModel: impl.harnessModel,
      }),
    })
  ).json();
  state.bootstrap.model = res.model;
  state.bootstrap.defaultHarness = res.harness ?? null;
  state.bootstrap.defaultHarnessModel = res.harnessModel ?? "";
});
document.getElementById("app-fallback-model").addEventListener("change", async (ev) => {
  const res = await (
    await api("/api/fallback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: ev.target.value }),
    })
  ).json();
  state.bootstrap.fallbackModel = res.fallbackModel;
});
document.getElementById("always-clear").onclick = async () => {
  try {
    await api("/api/permissions", { method: "DELETE" });
    await renderAlways();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
};
document.getElementById("always-add")?.addEventListener("click", async () => {
  const tool = document.getElementById("always-tool")?.value || "apply_patch";
  const raw = document.getElementById("always-key")?.value?.trim() || "";
  if (!raw) return;
  const body = tool === "shell" ? { tool, command: raw } : { tool, path: raw };
  try {
    await api("/api/permissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    document.getElementById("always-key").value = "";
    await renderAlways();
  } catch (err) {
    toast(String(err));
  }
});
document.getElementById("app-default-mode")?.addEventListener("change", async (ev) => {
  const res = await (
    await api("/api/default-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: ev.target.value }),
    })
  ).json();
  state.bootstrap.defaultPermissionMode = res.defaultPermissionMode;
});
document.getElementById("app-notify").addEventListener("change", async ({ target }) => {
  const wanted = target.checked;
  target.checked = await setNotices(wanted);
  document.getElementById("app-notify-blocked").hidden = target.checked === wanted;
});
document.getElementById("app-auto-compact")?.addEventListener("change", async (ev) => {
  const res = await (
    await api("/api/auto-compact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on: ev.target.checked }),
    })
  ).json();
  state.bootstrap.autoCompact = res.autoCompact;
});
document.getElementById("app-base-url")?.addEventListener("change", async (ev) => {
  const res = await (
    await api("/api/base-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl: ev.target.value }),
    })
  ).json();
  state.bootstrap.baseUrl = res.baseUrl;
});
document.getElementById("app-reviewer-model")?.addEventListener("change", async (ev) => {
  const res = await (
    await api("/api/reviewer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: ev.target.value }),
    })
  ).json();
  state.bootstrap.reviewerModel = res.reviewerModel;
});
