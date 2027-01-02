// The list that opens when you type @, / or a file name.

import { call } from "./api.js";
import { SLASH_CMDS, runSlash } from "./slash.js";
import { els, state } from "./state.js";

let pathSeq = 0;

let pathTimer = 0;

export let pathPending = false;

export function hidePalette() {
  pathSeq += 1;
  pathPending = false;
  clearTimeout(pathTimer);
  if (!els.palette) return;
  els.palette.hidden = true;
  els.palette.replaceChildren();
}

function insertAtCursor(extra) {
  const el = els.draft;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  el.value = `${el.value.slice(0, start)}${extra}${el.value.slice(end)}`;
  const pos = start + extra.length;
  el.setSelectionRange(pos, pos);
  el.focus();
}

function atToken(value, caret) {
  const left = value.slice(0, caret);
  const m = left.match(/(^|\s)(@(?:[A-Za-z0-9_./-]*))$/);
  return m ? m[2] : "";
}

function replaceAtToken(insert) {
  if (!els.draft) return;
  const caret = els.draft.selectionStart ?? 0;
  const value = els.draft.value;
  const cur = atToken(value, caret);
  const start = caret - cur.length;
  els.draft.value = `${value.slice(0, start)}${insert}${value.slice(caret)}`;
  const pos = start + insert.length;
  els.draft.setSelectionRange(pos, pos);
  hidePalette();
  els.draft.focus();
}

function paintPaletteOn() {
  if (!els.palette) return;
  if (els.palette.querySelector("button.on")) return;
  els.palette.querySelector("button")?.classList.add("on");
}

function pathButton(p) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = p;
  btn.onclick = () => replaceAtToken(`@${p} `);
  return btn;
}

export function renderPalette() {
  if (!els.draft || !els.palette) return;
  const caret = els.draft.selectionStart ?? els.draft.value.length;
  const value = els.draft.value;
  const at = atToken(value, caret);
  const slash = value.trimStart().startsWith("/") && !value.includes("\n");
  pathSeq += 1;
  pathPending = false;
  clearTimeout(pathTimer);
  els.palette.replaceChildren();
  if (at) {
    const remainder = at.slice(1);
    const q = remainder.toLowerCase();
    const bots = (state.bootstrap?.bots ?? []).filter(
      (b) => !q || b.id.includes(q) || (b.name || "").toLowerCase().includes(q),
    );
    for (const b of bots) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = "";
      btn.textContent = `@${b.id}`;
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = b.name;
      btn.append(hint);
      btn.onclick = () => replaceAtToken(`@${b.id} `);
      els.palette.append(btn);
    }
    const wantPaths =
      remainder.includes("/") || remainder.includes(".") || remainder.length >= 2;
    const seq = pathSeq;
    const qPath = remainder.replace(/^\.\//, "");
    if (wantPaths && qPath) {
      pathPending = true;
      pathTimer = setTimeout(() => {
        call(`/api/paths?q=${encodeURIComponent(qPath)}`)
          .then((r) => r.json())
          .then((data) => {
            if (seq !== pathSeq) return;
            const paths = Array.isArray(data.paths) ? data.paths : [];
            for (const p of paths) els.palette.append(pathButton(p));
            paintPaletteOn();
            els.palette.hidden = !els.palette.children.length;
            pathPending = false;
          })
          .catch(() => {
            if (seq !== pathSeq) return;
            pathPending = false;
          });
      }, 120);
    }
    paintPaletteOn();
    els.palette.hidden = !bots.length;
    return;
  }
  if (slash) {
    const q = value.trim().slice(1).toLowerCase();
    const cmds = SLASH_CMDS.filter((c) => !q || c.id.startsWith(q));
    for (const c of cmds) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `/${c.id}`;
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = c.hint;
      btn.append(hint);
      btn.onclick = () => runSlash(c.id);
      els.palette.append(btn);
    }
    els.palette.hidden = !cmds.length;
    return;
  }
  hidePalette();
}
