// Invited people: the name chip and the invite list.

import { api } from "./api.js";
import { forgetInvite, inviteToken, signIn, whoIs } from "./key.js";
import { state } from "./state.js";

/** Who you are here. What you see depends on it, so another person is another page load. */
async function changeWho(token) {
  const chip = document.getElementById("who-chip");
  const label = document.getElementById("who-label");
  const who = token ? await whoIs(token).catch(() => null) : null;
  if (token && !who) {
    chip.classList.add("invalid");
    label.textContent = "invalid";
    return;
  }
  if (who) signIn(token, who);
  else forgetInvite();
  location.reload();
}

export function paintWhoChip() {
  const { handle, owner } = state.bootstrap.me;
  document.getElementById("who-label").textContent = handle;
  document.documentElement.classList.toggle("guest", !owner);
  const input = document.getElementById("who-token");
  input.value = inviteToken();
  input.onchange = () => changeWho(input.value.trim());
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
