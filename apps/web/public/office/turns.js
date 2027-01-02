// Messages, tool calls, and receipts in the log.

import { api, shortenChatError } from "./api.js";
import { foldEl, ico, setCopy, timeEl } from "./dom.js";
import { openFilesModal } from "./files.js";
import { paintFace } from "./faces.js";
import { floorGame } from "./floor.js";
import { botIdFromWho, displayName, faceFor } from "./people.js";
import { activityLabel, paintLive, setActivity, toolLabel } from "./run.js";
import { pinBottom } from "./scroll.js";
import { els, state } from "./state.js";

// One open block per bot. Bots of one wave stream at the same time, and each
// keeps writing into its own block.
export let openTurns = new Map();

export function resetTurns(next = new Map()) {
  openTurns = next;
}

function startTurn(id, kind, ts) {
  const isYou = id === "you";
  const face = faceFor(id);
  const li = document.createElement("li");
  li.className = `msg ${isYou ? "you" : "bot"}`;
  if (kind === "error") li.classList.add("error");

  const avatar = document.createElement("span");
  avatar.className = "avatar";
  paintFace(avatar, id);
  avatar.title = isYou ? "You" : `${displayName(id)} · @${id}`;

  const col = document.createElement("div");
  col.className = "col";
  const whoEl = document.createElement("p");
  whoEl.className = "who";
  const nameEl = document.createElement("span");
  nameEl.className = "who-name";
  nameEl.style.color = face.fg;
  nameEl.textContent = displayName(id);
  whoEl.append(nameEl);
  if (!isYou && displayName(id).toLowerCase() !== id) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `@${id}`;
    whoEl.append(tag);
  }
  whoEl.append(timeEl(ts));

  const thinkBody = document.createElement("pre");
  thinkBody.className = "fold-body";
  const { fold: think } = foldEl("think", "Thinking", thinkBody);
  const toolList = document.createElement("ul");
  toolList.className = "fold-tools";
  const { fold: tools, summary: toolsSum } = foldEl("tools", "Tools", toolList);
  const folds = document.createElement("div");
  folds.className = "folds";
  folds.append(think, tools);

  const copy = document.createElement("div");
  copy.className = "copy";
  copy.dataset.raw = "";
  const live = document.createElement("p");
  live.className = "live";
  live.hidden = true;

  if (isYou || kind === "error") col.append(whoEl, copy);
  else col.append(whoEl, folds, copy, live);
  li.append(avatar, col);
  els.log.querySelector(".thread-empty")?.remove();
  els.log.append(li);
  const turn = { botId: id, li, col, copy, live, think, thinkBody, tools, toolsSum, toolList, toolCount: 0 };
  pinBottom();
  return turn;
}

export function ensureTurn(botId, ts) {
  let turn = openTurns.get(botId);
  if (!turn) {
    turn = startTurn(botId, undefined, ts);
    openTurns.set(botId, turn);
  }
  return turn;
}

/** The bot is finished. A block that never got content goes away. */
export function sealTurn(botId) {
  const turn = openTurns.get(botId);
  openTurns.delete(botId);
  if (!turn) return;
  paintLive(turn, "");
  const empty = !turn.copy.dataset.raw && turn.think.hidden && turn.tools.hidden;
  if (empty && !turn.col.querySelector(".receipt")) turn.li.remove();
}

export function sealAllTurns() {
  for (const botId of [...openTurns.keys()]) sealTurn(botId);
}

export function appendAccount(botId, text, seal, ts) {
  const turn = ensureTurn(botId, ts);
  setCopy(turn.copy, (turn.copy.dataset.raw || "") + text);
  if (seal) {
    sealTurn(botId);
  } else {
    floorGame?.say(botId, text);
    if (state.running) setActivity(botId, "Writing");
  }
  pinBottom();
  return turn.copy;
}

export function appendThinking(botId, text, ts) {
  if (!text) return;
  const turn = ensureTurn(botId, ts);
  if (state.running) setActivity(botId, "Thinking");
  turn.think.hidden = false;
  turn.thinkBody.textContent += text;
  pinBottom();
}

/** An <img> cannot send the key, so the picture is fetched and handed to it. */
async function loadShot(img, path) {
  try {
    const url = URL.createObjectURL(await (await api(`/api/shot?path=${encodeURIComponent(path)}`)).blob());
    img.onload = img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  } catch {
    img.remove();
  }
}

export function appendTool(botId, name, args, output, shot) {
  if (!name && !shot) return;
  const turn = ensureTurn(botId);
  // a row with output is a finished call: the model reads it next
  if (state.running) setActivity(botId, output === undefined ? activityLabel(name, args) : "Reading the result");
  const path = shot; // only real browser-tool shots attach an image  never scan output text
  // a result row belongs to the call that asked for it; parallel calls finish in any order
  const isResult = output !== undefined || Boolean(shot);
  const asked = isResult
    ? [...turn.toolList.children].find((el) => el.dataset.name === String(name ?? "") && !el.dataset.done)
    : undefined;
  if (isResult && !asked && !shot) return;
  const li = asked ?? document.createElement("li");
  if (isResult) li.dataset.done = "1";
  if (!asked) {
    turn.tools.hidden = false;
    turn.toolCount += 1;
    turn.toolsSum.textContent = turn.toolCount === 1 ? "1 tool call" : `${turn.toolCount} tool calls`;
    li.dataset.name = String(name ?? "");
    li.textContent = shot ? (toolLabel(name, args) || "screenshot") : toolLabel(name, args);
    turn.toolList.append(li);
  }
  if (path && !li.querySelector("img")) {
    const img = document.createElement("img");
    img.className = "desk-shot";
    img.alt = "Browser screenshot";
    li.append(img);
    loadShot(img, path);
  }
  pinBottom();
}

/** Takes the files of one turn back to how they were before it (ADR-0069). */
function undoControl(row, box) {
  const { kind, id } = state;
  const count = row.files.length === 1 ? row.files[0].path : `${row.files.length} files`;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "receipt-undo";
  btn.append(ico("undo"), "Undo");
  btn.title = `Put ${count} back to how it was before this turn`;
  const note = document.createElement("span");
  note.className = "receipt-note";
  note.setAttribute("role", "status");
  const settle = () => {
    box.classList.add("undone");
    btn.remove();
    note.classList.remove("failed");
    note.textContent = "Undone";
  };
  btn.onclick = async () => {
    const rest = row.disk ? "Your own edits to the same lines during that turn go too." : "Commands it ran are not undone.";
    if (!confirm(`Undo what @${row.botId} changed in ${count}? ${rest}`)) return;
    btn.disabled = true;
    try {
      await api("/api/undo", { method: "POST", body: JSON.stringify({ kind, id, receiptId: row.id }) });
      settle();
    } catch (err) {
      btn.disabled = false;
      note.classList.add("failed");
      note.textContent = String(err?.message ?? err);
    }
  };
  box.append(btn, note);
  if (row.undone) settle();
}

/** A CLI runs its own tools, so its files come from comparing the folder. What that leaves open is said here. */
function diskNote({ checked, alongside, more }) {
  const note = document.createElement("span");
  note.className = "receipt-note";
  if (!checked) note.textContent = "The project folder could not be compared, so changes are not listed.";
  else if (alongside.length) {
    const names = alongside.map(displayName).join(" and ");
    note.textContent = `${names} ${alongside.length > 1 ? "were" : "was"} at work too. Some of this may be theirs, so there is no Undo.`;
  } else if (more) note.textContent = "Too many files changed, so there is no Undo.";
  else note.textContent = "Crew did not read all of these files, so there is no Undo.";
  return note;
}

function costText({ input, output, cost }) {
  const tokens = `${(input + output).toLocaleString("en")} tokens`;
  if (cost === undefined) return tokens;
  if (cost > 0 && cost < 0.0001) return `${tokens}, under $0.0001`;
  return `${tokens}, $${cost > 0 && cost < 0.01 ? cost.toFixed(4) : cost.toFixed(2)}`;
}

/** Files named on a receipt. The rest are one click away. */
const MAX_SHOWN = 8;

/** What the engine saw this turn: changed files and commands (ADR-0065, ADR-0074). Not the bot's words. */
export function appendReceipt(row) {
  const { files = [], failed = [], commands = [], usage, disk, privateMessage } = row;
  const nothing = !files.length && !failed.length && !commands.length;
  if (nothing && !openTurns.has(row.botId)) return;
  const turn = ensureTurn(row.botId, row.ts);
  turn.col.querySelector(".receipt")?.remove();
  const box = document.createElement("div");
  box.className = "receipt";
  if (nothing && disk?.checked !== false) {
    box.classList.add("none");
    box.textContent = "No files changed";
    if (disk) box.title = "Crew compared the project folder before and after. Files that git ignores are not compared.";
  }
  const count = (cls, sign, n) => {
    const el = document.createElement("span");
    el.className = cls;
    el.textContent = `${sign}${n}`;
    return el;
  };
  const shown = files.length > MAX_SHOWN ? files.slice(0, MAX_SHOWN) : files;
  for (const file of shown) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "receipt-file";
    const verb = file.deleted ? "Deleted" : file.created ? "Created" : "Changed";
    btn.title = disk ? `${verb} during this turn. Open the diff.` : `${verb} by @${row.botId}. Open the diff.`;
    btn.append(ico("file"), file.path);
    if (file.deleted) btn.append(" deleted");
    if (file.added) btn.append(count("diff-add", "+", file.added));
    if (file.removed) btn.append(count("diff-del", "−", file.removed));
    btn.onclick = () => openFilesModal(file.path);
    box.append(btn);
  }
  const rest = files.length - shown.length + (disk?.more ?? 0);
  if (rest) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "receipt-file";
    btn.textContent = `${rest} more ${rest === 1 ? "file" : "files"}`;
    btn.onclick = () => openFilesModal();
    box.append(btn);
  }
  for (const path of failed) {
    const el = document.createElement("span");
    el.className = "receipt-file failed";
    el.append(ico("x"), `${path} not changed`);
    box.append(el);
  }
  for (const run of commands) {
    const fold = document.createElement("details");
    fold.className = `receipt-run ${run.ok ? "ok" : "failed"}`;
    const summary = document.createElement("summary");
    const verdict = document.createElement("span");
    verdict.textContent = run.ok ? "passed" : "failed";
    summary.append(ico(run.ok ? "check" : "x"), run.command, verdict);
    const tail = document.createElement("pre");
    tail.textContent = run.tail || "No output.";
    fold.append(summary, tail);
    box.append(fold);
  }
  if (files.length && row.id && (!disk || disk.undo)) undoControl(row, box);
  if (disk && (!disk.checked || (files.length && !disk.undo))) box.append(diskNote(disk));
  if (privateMessage) {
    const el = document.createElement("span");
    el.className = "receipt-note private";
    el.textContent = `There was also a private message to ${displayName(row.botId)}. This room cannot see it.`;
    box.append(el);
  }
  if (usage) {
    const el = document.createElement("span");
    el.className = "receipt-cost";
    el.textContent = costText(usage);
    el.title = `${usage.input.toLocaleString("en")} in, ${usage.output.toLocaleString("en")} out, as the model provider reported it`;
    box.append(el);
  }
  turn.copy.after(box);
  pinBottom();
}

export function appendStatus(text) {
  const li = document.createElement("li");
  li.className = "status";
  li.textContent = text;
  els.log?.append(li);
  pinBottom();
}

export function addMessage({ who, botId, text, kind, ts }) {
  const id = botIdFromWho(who, botId);
  if (id === "you" || kind === "error") {
    if (id === "you") sealAllTurns();
    else sealTurn(id);
    const turn = startTurn(id, kind, ts);
    setCopy(turn.copy, kind === "error" ? shortenChatError(text) : text);
    if (kind === "error" && state.lastPrompt && state.kind === "channel") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "retry";
      retry.textContent = "Retry";
      retry.onclick = () => {
        els.draft.value = state.lastPrompt;
        els.form.requestSubmit();
      };
      turn.copy.append(retry);
    }
    return turn.copy;
  }
  return appendAccount(id, text, true, ts);
}
