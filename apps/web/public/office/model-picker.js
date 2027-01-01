// The model picker that every sheet uses.

import { api } from "./api.js";
import { state } from "./state.js";

export function allowedModels() {
  return state.bootstrap?.models ?? [];
}

const VENDOR_NAMES = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  "google-ai-studio": "Google",
  "z-ai": "Z.AI",
  "x-ai": "xAI",
  "meta-llama": "Meta",
  mistralai: "Mistral",
  qwen: "Qwen",
  deepseek: "DeepSeek",
  cohere: "Cohere",
  perplexity: "Perplexity",
  nvidia: "NVIDIA",
  amazon: "Amazon",
  moonshotai: "Moonshot",
  minimax: "MiniMax",
  openrouter: "OpenRouter",
};

function providerGroup(id) {
  if (!id) return "";
  if (id.startsWith("harness:")) {
    const h = id.slice("harness:".length).split(":")[0];
    if (h === "claude") return "Claude";
    if (h === "codex") return "Codex";
    if (h === "grok") return "Grok";
    if (h === "opencode") return "OpenCode";
    return "Harnesses";
  }
  return "OpenRouter";
}

function modelShortName(id, label) {
  if (!id) return label || "";
  if (id.startsWith("harness:")) return label || id.slice("harness:".length);
  const rest = String(id).split("/").slice(1).join("/");
  return rest || label || id;
}

export function vendorLogo(name) {
  const key = String(name || "all").toLowerCase();
  const svg = (path, view = "0 0 24 24") => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    el.setAttribute("viewBox", view);
    el.setAttribute("class", "model-picker-logo");
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = path;
    return el;
  };
  if (key === "all") {
    return svg(
      '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    );
  }
  if (key === "openrouter") {
    return svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8" fill="none" stroke="currentColor" stroke-width="2"/>');
  }
  if (key === "claude") {
    return svg('<path d="M12 3l2.4 6.2L21 10l-5 4.1 1.6 6.9L12 17.6 6.4 21 8 14.1 3 10l6.6-.8z"/>');
  }
  if (key === "codex") {
    return svg(
      '<path d="M12 3.2c1.7-1 3.9-.6 5.2.9 1.3 1.5 1.5 3.7.7 5.5 1.7 1.2 2.4 3.4 1.8 5.4-.6 2-2.4 3.5-4.5 3.8-1.1 1.7-3.1 2.5-5.1 2.1-2-.4-3.5-1.9-4.1-3.8-1.8-.6-3.1-2.1-3.4-4-.3-1.9.5-3.8 2-4.9C3.8 6.4 4.6 4.3 6.3 3.2 8 2.1 10.2 2.2 12 3.2z"/>',
    );
  }
  if (key === "grok") {
    return svg('<path d="M5 5l6.2 7.4L5 19h3.2l4.4-5.3L17.2 19H19l-6.4-7.6L19 5h-3.2l-4.2 5.1L7.8 5z"/>');
  }
  if (key === "opencode") {
    return svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8" fill="none" stroke="currentColor" stroke-width="2"/>');
  }
  if (key === "openai") {
    return svg(
      '<path d="M12 3.2c1.7-1 3.9-.6 5.2.9 1.3 1.5 1.5 3.7.7 5.5 1.7 1.2 2.4 3.4 1.8 5.4-.6 2-2.4 3.5-4.5 3.8-1.1 1.7-3.1 2.5-5.1 2.1-2-.4-3.5-1.9-4.1-3.8-1.8-.6-3.1-2.1-3.4-4-.3-1.9.5-3.8 2-4.9C3.8 6.4 4.6 4.3 6.3 3.2 8 2.1 10.2 2.2 12 3.2z"/>',
    );
  }
  if (key === "anthropic") {
    return svg('<path d="M12 3l2.4 6.2L21 10l-5 4.1 1.6 6.9L12 17.6 6.4 21 8 14.1 3 10l6.6-.8z"/>');
  }
  if (key === "google") {
    return svg(
      '<circle cx="8" cy="8" r="3.2" fill="#ea4335"/><circle cx="16" cy="8" r="3.2" fill="#4285f4"/><circle cx="8" cy="16" r="3.2" fill="#fbbc04"/><circle cx="16" cy="16" r="3.2" fill="#34a853"/>',
    );
  }
  if (key === "xai" || key === "x-ai") {
    return svg('<path d="M5 5l6.2 7.4L5 19h3.2l4.4-5.3L17.2 19H19l-6.4-7.6L19 5h-3.2l-4.2 5.1L7.8 5z"/>');
  }
  if (key === "meta" || key === "meta-llama") {
    return svg('<path d="M7 16c-2.2-2.4-3-5-3-7.2C4 5.4 6 3.5 8.4 3.5c1.7 0 3 1 3.6 2.6.6-1.6 1.9-2.6 3.6-2.6C17.9 3.5 20 5.4 20 8.8c0 2.2-.8 4.8-3 7.2-1.6 1.8-3.4 3-5 3s-3.4-1.2-5-3z"/>');
  }
  if (key === "mistral" || key === "mistralai") {
    return svg('<path d="M4 18V6h3.2l2.2 5.5L12 6h3.2L12.8 18H9.6l1.5-5.2L8.6 18H4zm12.2 0V6H20v12h-3.8z"/>');
  }
  if (key === "harnesses") {
    return svg('<path d="M8 4h8v3H8zM5 9h14v3H5zm3 5h8v6H8z"/>');
  }
  if (key === "z.ai" || key === "z-ai") {
    return svg('<path d="M6 6h12v3.2L10.4 15H18V18H6v-3.2L13.6 9H6z"/>');
  }
  if (key === "qwen") {
    return svg('<circle cx="12" cy="12" r="8"/><path d="M9 12h6M12 9v6" fill="none" stroke="currentColor" stroke-width="2"/>');
  }
  if (key === "deepseek") {
    return svg('<path d="M5 12c0-4 3-7 7-7s7 3 7 7-3 8-7 8c-2 0-3-.6-4.2-1.6"/>');
  }
  const letter = document.createElement("span");
  letter.className = "model-picker-logo letter";
  letter.textContent = (name || "?").slice(0, 1).toUpperCase();
  return letter;
}

function catId(label) {
  if (!label || label === "All") return "all";
  return String(label).toLowerCase();
}

function pickerGroups(select) {
  const by = new Map();
  const order = [];
  const add = (group, value, label) => {
    if (!by.has(group)) {
      by.set(group, []);
      order.push(group);
    }
    by.get(group).push({ value, label });
  };
  for (const child of [...select.children]) {
    if (child.tagName === "OPTION") {
      if (!child.value) continue;
      add(providerGroup(child.value), child.value, child.textContent);
    } else if (child.tagName === "OPTGROUP") {
      const g = child.label || "OpenRouter";
      for (const opt of child.querySelectorAll("option")) {
        add(g, opt.value, opt.textContent);
      }
    }
  }
  const rank = ["OpenRouter", "Claude", "Codex", "Grok", "OpenCode"];
  const names = [...order].sort((a, b) => {
    const ia = rank.indexOf(a);
    const ib = rank.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  return names.map((n) => ({ label: n, items: by.get(n) || [] }));
}

export function closeModelPickers(except) {
  for (const menu of document.querySelectorAll(".model-picker-menu")) {
    if (menu === except) continue;
    menu.hidden = true;
    const wrap = menu._wrap;
    if (wrap && menu.parentNode !== wrap) wrap.append(menu);
  }
}

function pickerHost(wrap) {
  return wrap.closest("dialog") || document.body;
}

function placePickerMenu(wrap) {
  const btn = wrap.querySelector(".model-picker-btn");
  const menu = wrap._menu || wrap.querySelector(".model-picker-menu");
  if (!btn || !menu) return;
  const host = pickerHost(wrap);
  const br = btn.getBoundingClientRect();
  const hr =
    host === document.body
      ? { left: 8, width: window.innerWidth - 16, bottom: window.innerHeight - 8 }
      : host.getBoundingClientRect();
  const pad = 16;
  const left = hr.left + pad;
  const width = Math.max(240, hr.width - pad * 2);
  const top = br.bottom + 6;
  const maxH = Math.max(160, (hr.bottom || window.innerHeight) - top - pad);
  menu.style.position = "fixed";
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.width = `${width}px`;
  menu.style.maxHeight = `${maxH}px`;
  menu.style.zIndex = "20";
}

function syncPickerBtn(select) {
  const wrap = select?.closest(".model-picker");
  const btn = wrap?.querySelector(".model-picker-btn");
  if (!btn) return;
  const opt = select.selectedOptions[0];
  const text = opt?.value
    ? modelShortName(opt.value, opt.textContent)
    : opt?.textContent || "Select";
  btn.replaceChildren();
  if (opt?.value) btn.append(vendorLogo(providerGroup(opt.value)));
  const lab = document.createElement("span");
  lab.textContent = text;
  btn.append(lab);
  btn.title = opt?.value || text;
}

function renderPickerList(wrap, query) {
  const select = wrap.querySelector("select");
  const menu = wrap._menu || wrap.querySelector(".model-picker-menu");
  const list = menu?.querySelector(".model-picker-list");
  const cats = menu?.querySelector(".model-picker-cats");
  if (!select || !list) return;
  const q = String(query || "").trim().toLowerCase();
  const groups = pickerGroups(select);
  const cat = wrap.dataset.cat || "all";
  if (cats) {
    cats.replaceChildren();
    const makeCat = (id, label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "model-picker-cat";
      if (cat === id) b.classList.add("on");
      b.dataset.cat = id;
      b.append(vendorLogo(label));
      const span = document.createElement("span");
      span.textContent = label;
      b.append(span);
      return b;
    };
    cats.append(makeCat("all", "All"));
    for (const g of groups) cats.append(makeCat(catId(g.label), g.label));
  }
  list.replaceChildren();
  const blank = [...select.options].find((o) => o.parentElement === select && !o.value);
  const hit = (s) => !q || String(s || "").toLowerCase().includes(q);
  if (blank && cat === "all" && hit(blank.textContent)) {
    const li = document.createElement("li");
    li.className = "model-picker-item";
    if (!select.value) li.classList.add("on");
    li.dataset.value = "";
    li.textContent = blank.textContent;
    list.append(li);
  }
  for (const g of groups) {
    if (cat !== "all" && catId(g.label) !== cat) continue;
    const items = g.items.filter(
      (it) => hit(it.value) || hit(it.label) || hit(g.label) || hit(modelShortName(it.value, it.label)),
    );
    if (!items.length) continue;
    if (cat === "all") {
      const head = document.createElement("li");
      head.className = "model-picker-group";
      head.append(vendorLogo(g.label));
      const t = document.createElement("span");
      t.textContent = g.label;
      head.append(t);
      list.append(head);
    }
    for (const it of items) {
      const li = document.createElement("li");
      li.className = "model-picker-item";
      if (it.value === select.value) li.classList.add("on");
      li.dataset.value = it.value;
      li.append(vendorLogo(g.label));
      const col = document.createElement("span");
      col.className = "model-picker-copy";
      const name = document.createElement("strong");
      name.textContent = modelShortName(it.value, it.label);
      col.append(name);
      if (!it.value.startsWith("harness:")) {
        const id = document.createElement("span");
        id.className = "id";
        id.textContent = it.value;
        col.append(id);
      }
      li.append(col);
      list.append(li);
    }
  }
  if (!list.children.length) {
    const empty = document.createElement("li");
    empty.className = "model-picker-empty";
    empty.textContent = "No models match.";
    list.append(empty);
  }
}

function pickModelValue(wrap, value) {
  const select = wrap.querySelector("select");
  if (!select) return;
  select.value = value;
  syncPickerBtn(select);
  closeModelPickers();
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function bindModelPicker(select) {
  if (!select || select.closest(".model-picker")) {
    const wrap = select?.closest(".model-picker");
    if (wrap) {
      syncPickerBtn(select);
      if (!wrap.querySelector(".model-picker-menu")?.hidden) renderPickerList(wrap, wrap.querySelector(".model-picker-q")?.value);
    }
    return wrap;
  }
  const wrap = document.createElement("div");
  wrap.className = "model-picker";
  select.parentNode.insertBefore(wrap, select);
  select.classList.add("model-picker-native");
  select.tabIndex = -1;
  wrap.append(select);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "model-picker-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  const menu = document.createElement("div");
  menu.className = "model-picker-menu";
  menu.hidden = true;
  const q = document.createElement("input");
  q.type = "search";
  q.className = "model-picker-q";
  q.placeholder = "Search models…";
  q.autocomplete = "off";
  const body = document.createElement("div");
  body.className = "model-picker-body";
  const cats = document.createElement("div");
  cats.className = "model-picker-cats";
  const list = document.createElement("ul");
  list.className = "model-picker-list";
  body.append(cats, list);
  menu.append(q, body);
  wrap.append(btn, menu);
  wrap._menu = menu;
  menu._wrap = wrap;
  wrap.dataset.cat = "all";
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    const open = menu.hidden;
    closeModelPickers();
    if (!open) return;
    const show = () => {
      pickerHost(wrap).append(menu);
      menu.hidden = false;
      q.value = "";
      wrap.dataset.cat = "all";
      renderPickerList(wrap, "");
      placePickerMenu(wrap);
      q.focus();
    };
    show();
    if (select.id === "bot-model" || select.id === "app-default-model") {
      ensureProviderModels().then(() => {
        if (menu.hidden) return;
        const impl = readImplPicker(select);
        fillImplPicker(
          select,
          impl.harness ? select.dataset.orModel || "" : impl.model,
          impl.harness,
          [...select.options].find((o) => !o.value)?.textContent || "pick a model",
          impl.harnessModel,
        );
        renderPickerList(wrap, q.value);
        placePickerMenu(wrap);
      });
    }
  });
  q.addEventListener("input", () => renderPickerList(wrap, q.value));
  cats.addEventListener("click", (ev) => {
    const b = ev.target.closest(".model-picker-cat");
    if (!b) return;
    wrap.dataset.cat = b.dataset.cat || "all";
    renderPickerList(wrap, q.value);
    q.focus();
  });
  q.addEventListener("keydown", (ev) => {
    const items = [...list.querySelectorAll(".model-picker-item")];
    const i = items.findIndex((el) => el.classList.contains("on"));
    const go = (n) => {
      if (!items.length) return;
      const next = Math.max(0, Math.min(items.length - 1, n));
      items.forEach((el, j) => el.classList.toggle("on", j === next));
      items[next]?.scrollIntoView({ block: "nearest" });
    };
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      go(i < 0 ? 0 : i + 1);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      go(i < 0 ? items.length - 1 : i - 1);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const cur = list.querySelector(".model-picker-item.on") || items[0];
      if (cur) pickModelValue(wrap, cur.dataset.value ?? "");
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      menu.hidden = true;
      btn.focus();
    }
  });
  list.addEventListener("click", (ev) => {
    const item = ev.target.closest(".model-picker-item");
    if (!item) return;
    pickModelValue(wrap, item.dataset.value ?? "");
  });
  syncPickerBtn(select);
  return wrap;
}

if (!window.__crewPickerDoc) {
  window.__crewPickerDoc = true;
  document.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest(".model-picker") || ev.target.closest(".model-picker-menu")) return;
    closeModelPickers();
  });
}

export function fillModelSelect(select, current, blank) {
  if (!select) return;
  const ids = [...new Set([current, ...allowedModels()].filter(Boolean))];
  select.replaceChildren();
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = blank;
  select.append(empty);
  for (const id of ids) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = id;
    select.append(opt);
  }
  select.value = current || "";
  bindModelPicker(select);
}

function readyHarnesses() {
  return (state.bootstrap?.providerCards ?? []).filter(
    (c) => c.id !== "openrouter" && c.enabled && c.installed,
  );
}

export async function ensureProviderModels() {
  if (state.providerModels && Date.now() - (state.providerModelsAt || 0) < 60_000) return;
  try {
    state.providerModels = await (await api("/api/providers/models")).json();
    state.providerModelsAt = Date.now();
  } catch {
    state.providerModels = state.providerModels || {};
  }
}

export function fillImplPicker(select, model, harness, blank, harnessModel, openRouterOnly) {
  if (!select) return;
  if (openRouterOnly) {
    harness = null;
    harnessModel = "";
  }
  const hm = harnessModel || "";
  const current = harness ? (hm ? `harness:${harness}:${hm}` : `harness:${harness}`) : model || "";
  if (model) select.dataset.orModel = model;
  fillModelSelect(select, harness ? "" : model, blank);
  const catalogs = state.providerModels || {};
  if (!openRouterOnly) {
    for (const c of readyHarnesses()) {
      const group = document.createElement("optgroup");
      group.label = c.label;
      const def = document.createElement("option");
      def.value = `harness:${c.id}`;
      def.textContent = `${c.label} default`;
      group.append(def);
      for (const m of catalogs[c.id] || []) {
        const opt = document.createElement("option");
        opt.value = `harness:${c.id}:${m.id}`;
        opt.textContent = m.label || m.id;
        group.append(opt);
      }
      select.append(group);
    }
  }
  if (current && ![...select.querySelectorAll("option")].some((o) => o.value === current)) {
    const opt = document.createElement("option");
    opt.value = current;
    opt.textContent = hm || harness || current;
    select.append(opt);
  }
  select.value = current;
  bindModelPicker(select);
}

export function readImplPicker(select) {
  const raw = select?.value || "";
  if (raw.startsWith("harness:")) {
    const rest = raw.slice("harness:".length);
    const cut = rest.indexOf(":");
    if (cut < 0) return { model: "", harness: rest, harnessModel: "" };
    return { harness: rest.slice(0, cut), harnessModel: rest.slice(cut + 1), model: "" };
  }
  return { model: raw, harness: null, harnessModel: "" };
}

export function syncBotFallback() {
  const impl = readImplPicker(document.getElementById("bot-model"));
  const row = document.getElementById("bot-fallback")?.closest(".field");
  if (row) row.hidden = Boolean(impl.harness);
}
document.getElementById("bot-model")?.addEventListener("change", () => syncBotFallback());
