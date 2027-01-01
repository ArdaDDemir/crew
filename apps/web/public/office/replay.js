// Plays a job again from the log: the thread fills up and the floor acts it out.
// Nothing runs and nothing is written (ADR-0072).

import { api } from "./api.js";
import { askLabel } from "./ask-card.js";
import { ico, toast } from "./dom.js";
import { floorGame } from "./floor.js";
import { applyDesk } from "./panes.js";
import { displayName } from "./people.js";
import { renderPresence } from "./presence.js";
import { clock, jobsIn, planJob } from "./replay-plan.js";
import { activityLabel, renderWorkChip, setActivity } from "./run.js";
import { bindPane, els, paneRoot, state } from "./state.js";
import { openThread } from "./thread.js";
import { addMessage, appendReceipt, appendStatus, appendThinking, appendTool, resetTurns } from "./turns.js";
import { clearedAt } from "./unread.js";

const SPEEDS = [1, 2, 4];
const TICK_MS = 50;
/** One press of an arrow key on the position bar. */
const BAR_STEP = 250;

/** The replay on screen, if any. */
let film = null;

function askText({ botId, tool, args, allowed, reviewer }) {
  const who = reviewer ? "The reviewer" : "You";
  return `${displayName(botId)} asked to ${askLabel(tool, args)}. ${who} ${allowed ? "allowed" : "denied"} it.`;
}

/** Shows one step. `loud` is false while seeking: then nobody starts to talk. */
function show(row, loud) {
  const { type, botId } = row;
  if (type === "message") {
    addMessage(row);
    if (botId) setActivity(botId, null);
    if (loud) floorGame?.say(botId ?? "you", row.text);
  } else if (type === "start") setActivity(botId, "Starting");
  else if (type === "end") setActivity(botId, null);
  else if (type === "thinking") {
    appendThinking(botId, row.text, row.ts);
    setActivity(botId, "Thinking");
  } else if (type === "tool") {
    appendTool(botId, row.name, row.args, row.output, row.shot);
    setActivity(botId, activityLabel(row.name, row.args));
  } else if (type === "ask") {
    setActivity(botId, "Waiting for you");
    appendStatus(askText(row));
  } else if (type === "receipt") {
    // without its id it has no Undo: this is a film, not the office
    appendReceipt({ ...row, id: undefined });
    setActivity(botId, "Writing");
  } else if (type === "error") {
    addMessage({ ...row, who: `@${botId}`, kind: "error" }).querySelector(".retry")?.remove();
    setActivity(botId, null);
  } else if (type === "held" || type === "ignored") appendStatus(row.text);
}

function clearStage() {
  els.log.replaceChildren();
  resetTurns();
  state.busy.clear();
  state.activity = {};
  floorGame?.hush();
}

function showDue(loud) {
  const { steps } = film.plan;
  while (film.next < steps.length && steps[film.next].at <= film.at) show(steps[film.next++].row, loud);
}

function seek(at, loud = false) {
  bindPane(film.pane);
  clearStage();
  film.at = Math.min(at, film.plan.length);
  film.next = 0;
  showDue(loud);
  renderPresence();
  renderWorkChip();
  paintPlayer();
}

function setPlaying(on) {
  clearInterval(film.timer);
  film.playing = on;
  if (on) {
    let last = performance.now();
    film.timer = setInterval(() => {
      const now = performance.now();
      tick((now - last) * SPEEDS[film.speed]);
      last = now;
    }, TICK_MS);
  }
  paintPlayer();
}

function tick(ms) {
  // the other pane owns the floor and the open turns now
  if (state.activePane !== film.pane) {
    setPlaying(false);
    film.away = true;
    clearActivity();
    return;
  }
  film.at = Math.min(film.at + ms, film.plan.length);
  showDue(true);
  if (film.at >= film.plan.length) setPlaying(false);
  else paintPlayer();
}

function clearActivity() {
  if (state.running) return;
  resetTurns();
  state.busy.clear();
  state.activity = {};
  renderPresence();
  renderWorkChip();
}

function togglePlay() {
  if (!film.playing) {
    if (busy()) return;
    if (film.at >= film.plan.length) seek(0, true);
    else if (film.away) seek(film.at);
    film.away = false;
  }
  setPlaying(!film.playing);
}

function busy() {
  if (state.running) toast("Someone is working. Replay when they are done.");
  return state.running;
}

function openJob(index) {
  film.index = index;
  film.plan = planJob(film.jobs[index]);
  seek(0, true);
  setPlaying(true);
}

// ---------- the player ----------

function iconButton(name, label, onclick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "chip";
  btn.append(ico(name));
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.onclick = onclick;
  return btn;
}

function workTime(ms) {
  const minutes = Math.round(ms / 60_000);
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))} s of work`;
  return minutes < 60 ? `${minutes} min of work` : `${(ms / 3_600_000).toFixed(1)} h of work`;
}

function buildPlayer() {
  const box = document.createElement("section");
  box.className = "player";
  box.setAttribute("aria-label", "Replay");
  const head = document.createElement("div");
  head.className = "player-head";
  const title = document.createElement("p");
  head.append(title, iconButton("x", "Close the replay", () => openThread(film.kind, film.id)));
  const line = document.createElement("div");
  line.className = "player-line";
  const prev = iconButton("chevron", "Previous job", () => openJob(film.index - 1));
  prev.classList.add("player-prev");
  const play = iconButton("play", "Play", togglePlay);
  play.classList.add("primary");
  const next = iconButton("chevron", "Next job", () => openJob(film.index + 1));
  next.classList.add("player-next");
  const bar = document.createElement("input");
  bar.type = "range";
  bar.min = "0";
  bar.step = String(BAR_STEP);
  bar.setAttribute("aria-label", "Position");
  bar.oninput = () => {
    if (!busy()) seek(Number(bar.value));
  };
  const time = document.createElement("span");
  time.className = "player-time";
  const speed = document.createElement("button");
  speed.type = "button";
  speed.className = "chip";
  speed.title = "Speed";
  speed.onclick = () => {
    film.speed = (film.speed + 1) % SPEEDS.length;
    paintPlayer();
  };
  line.append(prev, play, next, bar, time, speed);
  box.append(head, line);
  return { box, title, prev, play, next, bar, time, speed };
}

function paintPlayer() {
  const { ui, plan, at, index, jobs, playing } = film;
  const started = new Date(jobs[index][0].ts);
  const when = Number.isNaN(started.getTime())
    ? ""
    : started.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  ui.title.textContent = [`Job ${index + 1} of ${jobs.length}`, when, workTime(plan.real)].filter(Boolean).join(", ");
  ui.prev.disabled = index === 0;
  ui.next.disabled = index === jobs.length - 1;
  const label = playing ? "Pause" : at >= plan.length ? "Play again" : "Play";
  if (ui.play.title !== label) {
    ui.play.replaceChildren(ico(playing ? "pause" : "play"));
    ui.play.title = label;
    ui.play.setAttribute("aria-label", label);
  }
  // a whole number of steps, or the bar could not reach the end
  ui.bar.max = String(Math.ceil(plan.length / BAR_STEP) * BAR_STEP);
  ui.bar.value = String(at);
  ui.bar.style.setProperty("--done", `${(at / plan.length) * 100}%`);
  ui.bar.setAttribute("aria-valuetext", `${clock(at)} of ${clock(plan.length)}`);
  ui.time.textContent = `${clock(at)} / ${clock(plan.length)}`;
  ui.speed.textContent = `${SPEEDS[film.speed]}x`;
}

/** The floor is the screen, so it gets the room. Only for now: your own choice comes back after. */
function bigFloor() {
  if (state.split !== "none" || window.innerWidth < 1100) return;
  const { classList } = document.querySelector(".stage");
  classList.remove("desk-off");
  classList.add("desk-wide");
}

async function loadJobs(kind, id) {
  const q = new URLSearchParams({ kind, id, thinking: "1", verbose: "1", replay: "1" });
  const rows = await (await api(`/api/thread?${q}`)).json();
  const cut = clearedAt(kind, id);
  return jobsIn(rows.filter((row) => !cut || row.ts >= cut));
}

/** Replays the last job of the open room. */
export async function startReplay() {
  const { kind, id, activePane: pane } = state;
  if (!id || busy()) return;
  let jobs;
  try {
    jobs = await loadJobs(kind, id);
  } catch (err) {
    toast(`Could not read the log. ${err.message}`);
    return;
  }
  if (!jobs.length) {
    toast("Nothing has happened here yet.");
    return;
  }
  // meanwhile a run may have started, or you went to another room
  if (state.running || state.activePane !== pane || state.kind !== kind || state.id !== id) return;
  endReplay(film?.pane);
  const root = paneRoot(pane);
  film = { pane, kind, id, jobs, speed: 0, next: 0, at: 0, ui: buildPlayer() };
  root.querySelector(".composer").hidden = true;
  root.querySelector(".dock").append(film.ui.box);
  root.classList.add("replaying");
  bigFloor();
  openJob(jobs.length - 1);
  film.ui.play.focus();
}

/** The pane is about to show a room, so a replay in it is over. */
export function endReplay(pane) {
  if (!film || film.pane !== pane) return;
  clearInterval(film.timer);
  film.ui.box.remove();
  const root = paneRoot(pane);
  root.querySelector(".composer").hidden = false;
  root.classList.remove("replaying");
  film = null;
  floorGame?.hush();
  clearActivity();
  applyDesk();
}
