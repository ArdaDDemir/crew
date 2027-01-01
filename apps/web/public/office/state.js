// What the office knows, and the parts of the page it paints.

export const state = {
  bootstrap: null,
  kind: "channel",
  id: "",
  editBotId: "",
  busy: new Set(),
  activity: {},
  lastPrompt: "",
  running: false,
  createKind: "channel",
  panes: [null, null],
  split: "none",
  activePane: 0,
  runPane: 0,
  deskOpen: sessionStorage.getItem("crew.deskOpen") !== "0",
  deskWide: localStorage.getItem("crew.deskWide") === "1",
};

export const paneAttach = [[], []];

export const els = {
  channels: document.getElementById("channel-list"),
  people: document.getElementById("people"),
  direct: document.getElementById("direct"),
  thread: null,
  log: null,
  title: null,
  kicker: null,
  modeBtn: null,
  modeModal: document.getElementById("mode-modal"),
  form: null,
  draft: null,
  send: null,
  stop: null,
  palette: null,
  settingsBtn: null,
  search: null,
  pinStrip: null,
  workChip: null,
  jumpLatest: null,
  attachChips: null,
  appSettings: document.getElementById("app-settings"),
  appModal: document.getElementById("app-modal"),
  channelModal: document.getElementById("channel-modal"),
  botModal: document.getElementById("bot-modal"),
  skillModal: document.getElementById("skill-modal"),
  desk: document.getElementById("desk"),
  hereList: document.getElementById("here-list"),
  deskLabel: document.getElementById("desk-label"),
  floorPlaque: document.getElementById("floor-plaque"),
  floorKit: document.getElementById("floor-kit"),
};

export function paneRoot(i) {
  return document.getElementById(`pane-${i}`) ?? document.getElementById("pane-0");
}

export function bindPane(i) {
  const r = paneRoot(i);
  if (!r) return;
  els.thread = r.querySelector(".thread");
  els.log = r.querySelector(".log");
  els.title = r.querySelector(".room-title");
  els.brief = r.querySelector(".room-brief");
  els.kicker = r.querySelector(".room-kicker");
  els.form = r.querySelector(".composer");
  els.draft = r.querySelector(".draft");
  els.send = r.querySelector(".send") || r.querySelector("button[type=submit]");
  els.stop = r.querySelector(".stop") || r.querySelector("#stop");
  els.palette = r.querySelector(".palette");
  els.modeBtn = r.querySelector(".mode-btn");
  els.settingsBtn = r.querySelector(".settings-btn");
  els.search = r.querySelector(".search");
  els.pinStrip = r.querySelector(".pin-strip");
  els.workChip = r.querySelector(".work-chip");
  els.jumpLatest = r.querySelector(".jump-latest");
  els.attachChips = r.querySelector(".attach-chips");
}

export function paneShows(kind, id) {
  return (state.panes ?? []).some((p) => p && p.kind === kind && p.id === id);
}

export function currentChannel() {
  if (state.kind !== "channel" || !state.id) return null;
  return state.bootstrap?.channels.find((c) => c.id === state.id) ?? null;
}

export function currentDm() {
  if (state.kind !== "dm" || !state.id) return null;
  return (state.bootstrap?.dms ?? []).find((d) => d.id === state.id) ?? null;
}

export function currentPermissionMode() {
  if (state.kind === "channel") return currentChannel()?.permissionMode ?? "auto-accept";
  if (state.kind === "dm") return currentDm()?.permissionMode ?? "auto-accept";
  return "auto-accept";
}
