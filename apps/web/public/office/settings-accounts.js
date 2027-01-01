// Settings: several accounts for one CLI, each a sign-in or an API key (ADR-0073).

import { api } from "./api.js";
import { copyText, ico, toast } from "./dom.js";
import { readImplPicker } from "./model-picker.js";
import { state } from "./state.js";

const CLIS = { claude: "Claude", codex: "Codex", grok: "Grok", opencode: "OpenCode" };
const VENDORS = {
  opencode: "OpenCode Zen",
  anthropic: "Anthropic",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  google: "Google",
};
const POLL_MS = 3000;
const POLL_TIMES = 60;

let poll = 0;

const accountsOf = (cli) => state.bootstrap?.accounts?.[cli] ?? { defaultId: "computer", accounts: [] };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, text, onclick) {
  const node = el("button", className, text);
  node.type = "button";
  node.onclick = onclick;
  return node;
}

/** Sends a change. The answer is the new list, without who is signed in, so that is asked after it. */
async function change(path, method, body) {
  const headers = { "Content-Type": "application/json" };
  const res = await api(`/api/accounts/${path}`, { method, headers, body: JSON.stringify(body ?? {}) });
  state.bootstrap.accounts = await res.json();
  state.providerModels = null;
  paintAccounts();
  await refreshAccounts();
}

const fail = (err) => toast(err.message ?? String(err));

function stateText(row) {
  if (row.key) return [row.vendor && VENDORS[row.vendor], `Key ${row.key}`].filter(Boolean).join(", ");
  if (row.signedIn === true) return row.plan ? `Signed in, ${row.plan} plan` : "Signed in";
  return row.signedIn === false ? "Not signed in" : "";
}

async function signIn(cli, row) {
  const res = await api(`/api/accounts/${cli}/${row.id}/sign-in`, { method: "POST" });
  const { opened, command } = await res.json();
  if (opened) toast(`Finish in the window of ${CLIS[cli]}.`);
  else {
    copyText(command);
    toast("Command copied. Run it in a terminal.");
  }
  watchSignIn(cli, row);
}

/** The sign-in happens outside of Crew, so look now and then if it is done. */
function watchSignIn(cli, row) {
  clearInterval(poll);
  let left = POLL_TIMES;
  poll = setInterval(async () => {
    left -= 1;
    if (left <= 0 || !document.getElementById("app-modal")?.open) return clearInterval(poll);
    await refreshAccounts();
    if (!accountsOf(cli).accounts.find((a) => a.id === row.id)?.signedIn) return;
    clearInterval(poll);
    toast(`${row.name} is signed in.`);
  }, POLL_MS);
}

function accountRow(cli, row, defaultId) {
  const li = el("li", "account");
  li.dataset.id = row.id;
  const pick = el("label", "account-pick");
  const radio = el("input");
  radio.type = "radio";
  radio.name = `account-${cli}`;
  radio.checked = row.id === defaultId;
  radio.onchange = () => change(`${cli}/${row.id}`, "PATCH", { default: true }).catch(fail);
  pick.append(radio, el("span", "account-name", row.name));
  const status = el("span", "account-state", stateText(row));
  if (row.signedIn === false) status.classList.add("off");
  li.append(pick, status);
  if (row.signedIn === false) li.append(button("ghost", "Sign in", () => signIn(cli, row).catch(fail)));
  if (row.key) {
    li.append(button("ghost", "Replace key", () => openForm(li.closest(".accounts"), cli, row)));
  }
  if (row.id !== "computer") {
    const drop = button("icon-btn", "", () => {
      const what = row.key ? "its key" : "its sign-in and history";
      if (!confirm(`Remove ${row.name}? This deletes ${what} from this computer.`)) return;
      change(`${cli}/${row.id}`, "DELETE").catch(fail);
    });
    drop.append(ico("trash"));
    drop.title = `Remove ${row.name}`;
    drop.setAttribute("aria-label", drop.title);
    li.append(drop);
  }
  return li;
}

function field(label, control) {
  const wrap = el("label", "account-field");
  wrap.append(el("span", "", label), control);
  return wrap;
}

/** Adds an account, or gives `old` a new key. */
function openForm(box, cli, old) {
  box.querySelector(".account-form")?.remove();
  box.querySelector(".account-add").hidden = true;
  const form = el("div", "account-form");
  const name = el("input");
  name.placeholder = "Work";
  name.maxLength = 40;
  const kind = el("select");
  kind.append(new Option("Sign in with the CLI", "login"), new Option("API key", "key"));
  const vendor = el("select");
  for (const [id, label] of Object.entries(VENDORS)) vendor.append(new Option(label, id));
  const key = el("input");
  key.type = "password";
  key.autocomplete = "off";
  const keyField = field("Key", key);
  const vendorField = field("Key from", vendor);
  const sync = () => {
    keyField.hidden = !old && kind.value !== "key";
    vendorField.hidden = Boolean(old) || keyField.hidden || cli !== "opencode";
  };
  kind.onchange = sync;
  sync();
  const close = () => {
    form.remove();
    box.querySelector(".account-add").hidden = false;
  };
  const save = () => {
    const sent = old
      ? change(`${cli}/${old.id}`, "PATCH", { key: key.value })
      : change(cli, "POST", { name: name.value, kind: kind.value, key: key.value, vendor: vendor.value });
    sent.then(close).catch(fail);
  };
  form.onkeydown = (ev) => {
    if (ev.key !== "Enter" || ev.target.tagName !== "INPUT") return;
    ev.preventDefault();
    save();
  };
  const actions = el("div", "account-actions");
  actions.append(button("primary", old ? "Save key" : "Add account", save), button("ghost", "Cancel", close));
  if (!old) form.append(field("Name", name), field("How it pays", kind));
  form.append(vendorField, keyField, actions);
  box.append(form);
  (old ? key : name).focus();
}

function buildBox(cli) {
  const box = el("section", "accounts");
  const title = el("p", "field-label", "Accounts ");
  const help = button("help", "?");
  help.dataset.tip =
    "The marked account works for everyone who has no account of their own. A person can have another one. Crew never changes accounts by itself, also not at a limit.";
  title.append(help);
  box.append(title, el("ul", "account-list"), button("ghost account-add", "Add account", () => openForm(box, cli)));
  return box;
}

export function paintAccounts() {
  for (const card of document.querySelectorAll("[data-harness]")) {
    const cli = card.dataset.harness;
    let box = card.querySelector(".accounts");
    if (!box) {
      box = buildBox(cli);
      card.querySelector(".provider-body").prepend(box);
    }
    const { defaultId, accounts } = accountsOf(cli);
    box.querySelector(".account-list").replaceChildren(...accounts.map((row) => accountRow(cli, row, defaultId)));
  }
  fillAccountSelect();
}

export async function refreshAccounts() {
  state.bootstrap.accounts = await (await api("/api/accounts")).json();
  paintAccounts();
}

// ---------- the account of a person ----------

/** Shows the accounts of the chosen CLI, when there is something to choose. */
export function fillAccountSelect(chosen) {
  const select = document.getElementById("bot-account");
  const { harness } = readImplPicker(document.getElementById("bot-model"));
  const { defaultId, accounts } = accountsOf(harness);
  const current = chosen ?? select.value;
  select.closest(".field").hidden = accounts.length < 2;
  const usual = accounts.find((row) => row.id === defaultId)?.name ?? defaultId;
  select.replaceChildren(new Option(`Default (${usual})`, ""), ...accounts.map((row) => new Option(row.name, row.id)));
  // keep a deleted account in sight instead of moving the person to another one
  if (current && harness && !accounts.some((row) => row.id === current)) select.append(new Option(`${current} (gone)`, current));
  select.value = current;
  if (select.selectedIndex < 0) select.value = "";
}

document.getElementById("bot-model")?.addEventListener("change", () => fillAccountSelect(""));
