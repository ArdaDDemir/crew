// Skills on the person sheet.

import { api } from "./api.js";
import { ico, setBtnText } from "./dom.js";
import { els, state } from "./state.js";
import { addMessage } from "./turns.js";

function skillPreview() {
  const name = document
    .getElementById("skill-name")
    .value.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const desc = document.getElementById("skill-desc").value.trim();
  const body = document.getElementById("skill-body").value.replace(/\s+$/, "");
  document.getElementById("skill-preview").textContent =
    `---\nname: ${name || "…"}\ndescription: ${JSON.stringify(desc || "…")}\n---\n\n${body || "… "}\n`;
}

function setSkillEdit(name) {
  state.editSkillName = name || "";
  setBtnText("skill-save", name ? "Save skill" : "Add skill");
  document.getElementById("skill-delete").hidden = !name;
  skillPreview();
}

export function clearSkillForm() {
  document.getElementById("skill-name").value = "";
  document.getElementById("skill-desc").value = "";
  document.getElementById("skill-body").value = "";
  setSkillEdit("");
}

export function setSkillOpenEnabled(on) {
  const btn = document.getElementById("skill-open");
  const hint = document.getElementById("skill-open-hint");
  btn.disabled = !on;
  hint.hidden = on;
}

function openSkillSheet(existing) {
  const id = state.editBotId;
  document.getElementById("skill-bot-label").textContent = existing
    ? `@${id} · ${existing}`
    : `@${id} · new`;
  els.skillModal.showModal();
  skillPreview();
  document.getElementById("skill-name").focus();
}

export function renderSkills(skills) {
  const list = document.getElementById("bot-skills");
  list.replaceChildren();
  if (!skills?.length) {
    const empty = document.createElement("li");
    empty.className = "desk-empty";
    empty.textContent = "No skills yet.";
    list.append(empty);
    return;
  }
  for (const s of skills) {
    const li = document.createElement("li");
    li.className = "skill-card";
    const copy = document.createElement("div");
    copy.className = "skill-copy";
    const name = document.createElement("strong");
    name.textContent = s.name;
    const desc = document.createElement("span");
    desc.textContent = s.description || "";
    copy.append(name, desc);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "edit del";
    del.title = `Delete ${s.name}`;
    del.setAttribute("aria-label", `Delete ${s.name}`);
    del.append(ico("trash"));
    del.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      deleteSkill(s.name);
    };
    li.append(copy, del);
    li.onclick = async () => {
      try {
        const skill = await (
          await api(`/api/bot/${state.editBotId}/skills/${encodeURIComponent(s.name)}`)
        ).json();
        document.getElementById("skill-name").value = skill.name ?? s.name;
        document.getElementById("skill-desc").value = skill.description ?? s.description ?? "";
        document.getElementById("skill-body").value = skill.body ?? "";
        setSkillEdit(skill.name ?? s.name);
        openSkillSheet(skill.name ?? s.name);
      } catch (err) {
        addMessage({ who: "error", text: String(err), kind: "error" });
      }
    };
    list.append(li);
  }
}

async function deleteSkill(name) {
  const id = state.editBotId;
  if (!id || !name) return;
  if (!confirm(`Delete skill ${name}? The SKILL.md is removed.`)) return;
  try {
    const data = await (await api(`/api/bot/${id}/skills/${encodeURIComponent(name)}`, { method: "DELETE" })).json();
    renderSkills(data.skills ?? []);
    if (state.editSkillName === name) clearSkillForm();
    if (els.skillModal.open) els.skillModal.close();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

async function saveSkill() {
  const id = state.editBotId;
  const name = document.getElementById("skill-name").value.trim();
  if (!id || !name) return;
  try {
    const data = await (
      await api(`/api/bot/${id}/skills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: document.getElementById("skill-desc").value.trim(),
          body: document.getElementById("skill-body").value,
        }),
      })
    ).json();
    const was = state.editSkillName;
    const next = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (was && next && was !== next) {
      await api(`/api/bot/${id}/skills/${encodeURIComponent(was)}`, { method: "DELETE" }).catch(() => {});
      const fresh = await (await api(`/api/bot/${id}`)).json();
      renderSkills(fresh.skills ?? []);
    } else {
      renderSkills(data.skills ?? []);
    }
    clearSkillForm();
    if (els.skillModal.open) els.skillModal.close();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

document.getElementById("skill-open").addEventListener("click", () => {
  if (document.getElementById("skill-open").disabled) return;
  clearSkillForm();
  openSkillSheet("");
});
document.getElementById("skill-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  saveSkill();
});
document.getElementById("skill-delete").addEventListener("click", () => {
  deleteSkill(state.editSkillName);
});
for (const id of ["skill-name", "skill-desc", "skill-body"]) {
  document.getElementById(id).addEventListener("input", skillPreview);
}
