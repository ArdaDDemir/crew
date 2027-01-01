// Settings: which models the pickers offer.

import { api } from "./api.js";
import { allowedModels, fillImplPicker } from "./model-picker.js";
import { paintProviderCards } from "./settings-providers.js";
import { state } from "./state.js";

export function renderAllowedChips() {
  const box = document.getElementById("allowed-chips");
  box.replaceChildren();
  for (const id of allowedModels()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `${id}  ×`;
    btn.title = "Remove";
    btn.onclick = () => {
      persistAllowed(allowedModels().filter((x) => x !== id));
    };
    box.append(btn);
  }
}

export function fillSettingsSelects() {
  fillImplPicker(
    document.getElementById("app-default-model"),
    state.bootstrap.model,
    state.bootstrap.defaultHarness,
    "pick a model",
    state.bootstrap.defaultHarnessModel,
  );
  fillImplPicker(
    document.getElementById("app-fallback-model"),
    state.bootstrap.fallbackModel,
    null,
    "none",
  );
  fillImplPicker(
    document.getElementById("app-reviewer-model"),
    state.bootstrap.reviewerModel ?? "",
    null,
    "Off (auto → supervised)",
  );
  const mode = document.getElementById("app-default-mode");
  if (mode) mode.value = state.bootstrap.defaultPermissionMode || "auto-accept";
  const compact = document.getElementById("app-auto-compact");
  if (compact) compact.checked = state.bootstrap.autoCompact !== false;
  const base = document.getElementById("app-base-url");
  if (base) base.value = state.bootstrap.baseUrl || "";
  const path = document.getElementById("app-workspace-path");
  if (path) path.textContent = state.bootstrap.cwd || "";
  const ver = document.getElementById("app-about-ver");
  if (ver) ver.textContent = state.bootstrap.version || "";
  const upd = document.getElementById("app-update-url");
  if (upd) upd.value = state.bootstrap.updateUrl || "";
  const auto = document.getElementById("app-update-auto");
  if (auto) auto.checked = state.bootstrap.autoUpdate !== false;
}

async function persistAllowed(ids) {
  const res = await (
    await api("/api/allowed-models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    })
  ).json();
  state.bootstrap.models = res.models;
  renderAllowedChips();
  fillSettingsSelects();
  paintProviderCards();
}

export async function loadCatalog(q) {
  const box = document.getElementById("catalog");
  const query = String(q || "").trim();
  if (query.length < 2) {
    box.textContent = "Type 2+ characters to search OpenRouter.";
    return;
  }
  box.textContent = "Searching…";
  try {
    const res = await (await api(`/api/models?q=${encodeURIComponent(query)}`)).json();
    box.replaceChildren();
    for (const m of res.models ?? []) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "catalog-row";
      if (allowedModels().includes(m.id)) row.classList.add("on");
      const col = document.createElement("span");
      col.className = "catalog-copy";
      const h = document.createElement("strong");
      h.textContent = m.name || m.id;
      const id = document.createElement("span");
      id.className = "id";
      id.textContent = m.id;
      col.append(h, id);
      const allow = document.createElement("span");
      allow.className = "allow";
      allow.textContent = allowedModels().includes(m.id) ? "on" : "add";
      row.append(col, allow);
      row.onclick = () => {
        const have = allowedModels().includes(m.id);
        persistAllowed(have ? allowedModels().filter((x) => x !== m.id) : [...allowedModels(), m.id]);
        row.classList.toggle("on", !have);
        allow.textContent = have ? "add" : "on";
      };
      box.append(row);
    }
    if (!box.children.length) box.textContent = "No models match.";
  } catch (err) {
    box.textContent = String(err);
  }
}

let catalogTimer = 0;
document.getElementById("model-search").addEventListener("input", (ev) => {
  clearTimeout(catalogTimer);
  catalogTimer = setTimeout(() => loadCatalog(ev.target.value), 250);
});
