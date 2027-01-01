// The office floor beside the chat: desks, doors, furniture.

import { createFloor } from "../floor-game.js";
import { clampToRoom, youHome as isoYouHome } from "../floor-iso.js";
import { api, inviteToken } from "./api.js";
import { lookFor } from "./looks.js";
import { paneOpen } from "./panes.js";
import { displayName } from "./people.js";
import { els, state } from "./state.js";
import { addMessage } from "./turns.js";

function floorPose(id) {
  const line = String(state.activity[id] || "");
  if (!line) return "idle";
  if (/^Thinking/i.test(line)) return "thinking";
  if (/^Writing/i.test(line)) return "writing";
  return "working";
}

export let floorGame = null;

function ensureFloorGame() {
  if (floorGame) return floorGame;
  const canvas = document.getElementById("floor-canvas");
  if (!canvas) return null;
  try {
  floorGame = createFloor(canvas, {
    onPersonClick: (id) => paneOpen(state.activePane, "dm", "human__" + id),
    onDoorClick: (id) => paneOpen(state.activePane, "channel", id),
    onTileClick: (tile) => floorGame.walkTo(tile),
    onFurnitureClick: (id) => removeFurniture(id),
    onPlace: (tile) => placeFurnitureAt(tile),
  });
  } catch (e) {
    window.__floorCreateError = String(e && e.stack || e);
    floorGame = null;
  }
  window.__floorGame = floorGame;
  return floorGame;
}

function floorLookOf(id) {
  return lookFor(id) || { skin: "mid", hair: "short", top: "tee" };
}

function toTileFurniture(items) {
  return (items ?? []).map((f) => ({
    id: f.id,
    kind: f.kind,
    ...clampToRoom({ x: Math.round(Number(f.x) / 8), y: Math.round(Number(f.y) / 8) }),
  }));
}

function renderFloorFurniture(items) {
  state.floorItems = items ?? [];
  ensureFloorGame()?.setState({ furniture: toTileFurniture(state.floorItems) });
}

async function refreshFloorFurniture() {
  if (state.kind !== "channel" || !state.id) {
    state.floorItems = [];
    state.floorFurnRoom = "";
    renderFloorFurniture([]);
    return;
  }
  const room = state.id;
  if (state.floorFurnRoom === room) return;
  state.floorItems = [];
  renderFloorFurniture([]);
  const seq = (state.floorFetchSeq = (state.floorFetchSeq || 0) + 1);
  try {
    const data = await (await api("/api/floor?id=" + encodeURIComponent(room))).json();
    if (seq !== state.floorFetchSeq) return;
    if (state.kind !== "channel" || state.id !== room) return;
    state.floorFurnRoom = room;
    state.floorItems = data.furniture ?? [];
    renderFloorFurniture(state.floorItems);
  } catch {
    if (seq !== state.floorFetchSeq) return;
    if (state.id !== room) return;
    state.floorItems = [];
    renderFloorFurniture([]);
  }
}

function paintFloorHint() {
  const hint = document.getElementById("floor-hint");
  const box = document.getElementById("floor");
  const hold = state.floorHold;
  if (hint) {
    hint.textContent = hold
      ? "Click to place " + hold + " · Esc to cancel"
      : state.kind === "channel"
        ? "Click floor to walk · a person to DM · drag to pan, wheel to zoom"
        : "Click floor to walk · a door to enter";
  }
  box?.classList.toggle("holding", Boolean(hold));
}

export function clearFloorHold() {
  state.floorHold = "";
  const kit = els.floorKit;
  if (kit) {
    for (const el of kit.querySelectorAll("[data-kind]")) el.classList.remove("on");
  }
  ensureFloorGame()?.setHold("");
  paintFloorHint();
}

async function placeFurnitureAt(tile) {
  const kind = state.floorHold;
  if (!kind || inviteToken() || state.kind !== "channel" || !state.id) return;
  const furniture = [
    ...(state.floorItems ?? []),
    { id: "f" + Date.now().toString(36), kind, x: tile.x * 8, y: tile.y * 8 },
  ];
  try {
    const saved = await (
      await api("/api/floor", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.id, furniture }),
      })
    ).json();
    state.floorFurnRoom = state.id;
    state.floorItems = saved.furniture ?? furniture;
    renderFloorFurniture(state.floorItems);
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

async function removeFurniture(id) {
  if (inviteToken() || state.kind !== "channel" || !state.id) return;
  const furniture = (state.floorItems ?? []).filter((f) => f.id !== id);
  try {
    const saved = await (
      await api("/api/floor", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.id, furniture }),
      })
    ).json();
    state.floorFurnRoom = state.id;
    state.floorItems = saved.furniture ?? furniture;
    renderFloorFurniture(state.floorItems);
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

function bindFloorKit() {
  const kit = els.floorKit;
  if (!kit || kit.dataset.bound) return;
  kit.dataset.bound = "1";
  document.getElementById("floor-decor")?.addEventListener("toggle", (ev) => {
    if (!ev.target.open) clearFloorHold();
  });
  kit.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-kind]");
    if (!btn) return;
    ev.stopPropagation();
    const kind = btn.dataset.kind;
    state.floorHold = state.floorHold === kind ? "" : kind;
    for (const el of kit.querySelectorAll("[data-kind]")) {
      el.classList.toggle("on", el.dataset.kind === state.floorHold);
    }
    ensureFloorGame()?.setHold(state.floorHold);
    paintFloorHint();
  });
  if (!kit.dataset.boundEsc) {
    kit.dataset.boundEsc = "1";
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && state.floorHold) {
        ev.preventDefault();
        clearFloorHold();
      }
    });
  }
}

function renderFloorDoors() {
  const channels = state.bootstrap?.channels ?? [];
  const here = state.kind === "channel" ? state.id : "";
  const others = channels.filter((ch) => ch.id !== here);
  ensureFloorGame()?.setState({
    doors: others.map((ch) => ({ id: ch.id, label: ch.id, title: ch.title || ch.id })),
  });
}

export function renderFloor(hereIds, leadId) {
  const game = ensureFloorGame();
  bindFloorKit();
  renderFloorDoors();
  if (els.floorKit) els.floorKit.hidden = Boolean(inviteToken()) || state.kind !== "channel";
  paintFloorHint();
  refreshFloorFurniture();
  const plaque = els.floorPlaque;
  if (plaque) {
    plaque.textContent =
      state.kind === "channel" && state.id ? "#" + state.id : "1:1";
  }
  if (!game) return;
  const members = hereIds.map((id) => ({
    id,
    name: displayName(id),
    look: floorLookOf(id),
    activity: state.activity[id] || "",
    pose: floorPose(id),
    lead: id === leadId,
  }));
  game.setState({
    members,
    furniture: toTileFurniture(state.floorItems),
    roomLabel: plaque?.textContent ?? "",
    you: { look: floorLookOf("you"), home: isoYouHome(hereIds.length) },
  });
}
