// Invited people: the name chip and the invite list.

import { api, inviteToken } from "./api.js";

function paintWhoChip() {
  const token = inviteToken();
  const input = document.getElementById("who-token");
  const label = document.getElementById("who-label");
  const chip = document.getElementById("who-chip");
  if (input && input.value !== token) input.value = token;
  if (!label) return;
  chip?.classList.remove("invalid");
  if (!token) {
    label.textContent = "owner";
    return;
  }
  api("/api/who")
    .then((res) => res.json())
    .then((who) => {
      chip?.classList.remove("invalid");
      label.textContent = String(who.handle || who.id || "invite");
    })
    .catch(() => {
      chip?.classList.add("invalid");
      label.textContent = "invalid";
    });
}

export function bindWhoChip() {
  const input = document.getElementById("who-token");
  if (!input || input.dataset.bound) return;
  input.dataset.bound = "1";
  input.value = inviteToken();
  paintWhoChip();
  const save = () => {
    const raw = input.value.trim();
    if (raw) localStorage.setItem("crew.inviteToken", raw);
    else localStorage.removeItem("crew.inviteToken");
    paintWhoChip();
  };
  input.addEventListener("change", save);
  input.addEventListener("blur", save);
  input.addEventListener("input", save);
}

export async function loadInvites() {
  const list = document.getElementById("invite-list");
  if (!list) return;
  try {
    const data = await (await api("/api/humans")).json();
    list.replaceChildren();
    for (const h of data.humans ?? []) {
      const li = document.createElement("li");
      li.className = "invite-row-item";
      const meta = document.createElement("span");
      meta.textContent = `${h.handle} (@${h.id})${h.invited ? "" : " — revoked"}`;
      const rev = document.createElement("button");
      rev.type = "button";
      rev.className = "danger";
      rev.textContent = "Revoke";
      rev.disabled = !h.invited;
      rev.onclick = async () => {
        try {
          await api("/api/humans/revoke", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: h.id }),
          });
          await loadInvites();
        } catch (err) {
          const once = document.getElementById("invite-once");
          if (once) {
            once.hidden = false;
            once.textContent = String(err);
          }
        }
      };
      li.append(meta, rev);
      list.append(li);
    }
    if (!list.children.length) {
      const empty = document.createElement("li");
      empty.className = "field-hint";
      empty.textContent = "No extra people yet.";
      list.append(empty);
    }
  } catch (err) {
    list.textContent = String(err);
  }
}

document.getElementById("invite-create")?.addEventListener("click", async () => {
  const id = document.getElementById("invite-id")?.value.trim() ?? "";
  const handle = document.getElementById("invite-handle")?.value.trim() ?? "";
  const once = document.getElementById("invite-once");
  try {
    const res = await (await api("/api/humans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, handle: handle || id }),
    })).json();
    if (once) {
      once.hidden = false;
      once.textContent = `Token (once): ${res.token}`;
    }
    const idEl = document.getElementById("invite-id");
    const handleEl = document.getElementById("invite-handle");
    if (idEl) idEl.value = "";
    if (handleEl) handleEl.value = "";
    await loadInvites();
  } catch (err) {
    if (once) {
      once.hidden = false;
      once.textContent = String(err);
    }
  }
});
