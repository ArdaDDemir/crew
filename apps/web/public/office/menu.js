// Right-click menus.

import { copyText } from "./dom.js";
import { activatePane, paneOpen, splitOpen } from "./panes.js";
import { dmWith, latestHumanDm } from "./people.js";
import { messageCopyText, pinMessage } from "./pins.js";
import { openPersonDm, persistDmPrefs } from "./rail.js";
import { els, state } from "./state.js";
import { addMessage } from "./turns.js";
import { markUnread } from "./unread.js";

export function closeMenu() {
  const menu = document.getElementById("ctx-menu");
  if (menu) menu.hidden = true;
}

function openMenu(x, y, items) {
  const menu = document.getElementById("ctx-menu");
  if (!menu || !items?.length) return;
  if (document.querySelector("dialog[open]")) return;
  menu.replaceChildren();
  for (const item of items) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.id = item.id;
    btn.textContent = item.label;
    if (item.danger) btn.classList.add("danger");
    btn.onclick = () => {
      closeMenu();
      item.run?.();
    };
    li.append(btn);
    menu.append(li);
  }
  menu.hidden = false;
  const pad = 6;
  const mw = menu.offsetWidth;
  const mh = menu.offsetHeight;
  let left = x;
  let top = y;
  if (left + mw > innerWidth - pad) left = innerWidth - mw - pad;
  if (top + mh > innerHeight - pad) top = innerHeight - mh - pad;
  if (left < pad) left = pad;
  if (top < pad) top = pad;
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function railMenuItems(kind, id) {
  const items = [
    {
      id: "open",
      label: "Open",
      run: () => {
        if (kind === "person") openPersonDm(id);
        else paneOpen(state.activePane, kind, id);
      },
    },
    {
      id: "open-right",
      label: "Open to the right",
      run: () => {
        if (kind === "person") {
          splitOpen("dm", latestHumanDm(id)?.id || dmWith(id), "right");
        } else {
          splitOpen(kind, id, "right");
        }
      },
    },
    {
      id: "open-below",
      label: "Open below",
      run: () => {
        if (kind === "person") {
          splitOpen("dm", latestHumanDm(id)?.id || dmWith(id), "below");
        } else {
          splitOpen(kind, id, "below");
        }
      },
    },
    {
      id: "copy-id",
      label: "Copy id",
      run: () => {
        const text =
          kind === "channel" ? `#${id}` : kind === "person" ? `@${id}` : id;
        copyText(text);
      },
    },
  ];
  if (kind === "dm") {
    items.push({
      id: "mark-unread",
      label: "Mark unread",
      run: () => markUnread("dm", id),
    });
    const row = (state.bootstrap?.dms ?? []).find((d) => d.id === id);
    if (row?.archived) {
      items.push({
        id: "unarchive",
        label: "Unarchive",
        run: () =>
          persistDmPrefs((p) => ({
            archived: (p.archived || []).filter((x) => x !== id),
            deleted: p.deleted || [],
          })).catch((err) => addMessage({ who: "error", text: String(err), kind: "error" })),
      });
    } else {
      items.push({
        id: "archive",
        label: "Archive",
        run: () =>
          persistDmPrefs((p) => ({
            archived: (p.archived || []).includes(id) ? p.archived : [...(p.archived || []), id],
            deleted: (p.deleted || []).filter((x) => x !== id),
          })).catch((err) => addMessage({ who: "error", text: String(err), kind: "error" })),
      });
    }
    items.push({
      id: "delete-chat",
      label: "Delete",
      danger: true,
      run: () => {
        if (!confirm("Hide this chat from the list? The log stays on disk.")) return;
        persistDmPrefs((p) => ({
          archived: (p.archived || []).filter((x) => x !== id),
          deleted: (p.deleted || []).includes(id) ? p.deleted : [...(p.deleted || []), id],
        })).catch((err) => addMessage({ who: "error", text: String(err), kind: "error" }));
      },
    });
  }
  return items;
}

function showRailMenu(ev, kind, id) {
  if (document.querySelector("dialog[open]")) return;
  ev.preventDefault();
  openMenu(ev.clientX, ev.clientY, railMenuItems(kind, id));
}

els.channels.addEventListener("contextmenu", (ev) => {
  const btn = ev.target.closest("#channel-list [data-id]");
  if (!btn || !btn.dataset.id) return;
  showRailMenu(ev, "channel", btn.dataset.id);
});

els.people.addEventListener("contextmenu", (ev) => {
  const chat = ev.target.closest(".dm-row");
  if (chat?.dataset.id && els.people.contains(chat)) {
    showRailMenu(ev, "dm", chat.dataset.id);
    return;
  }
  const row = ev.target.closest(".person");
  if (!row || !els.people.contains(row) || !row.dataset.id) return;
  showRailMenu(ev, "person", row.dataset.id);
});

els.direct.addEventListener("contextmenu", (ev) => {
  const row = ev.target.closest(".dm-row");
  if (!row || !els.direct.contains(row) || !row.dataset.id) return;
  showRailMenu(ev, "dm", row.dataset.id);
});

export function onLogContextMenu(ev) {
  const log = ev.currentTarget;
  const msg = ev.target.closest(".msg");
  if (!msg || !log.contains(msg)) return;
  if (document.querySelector("dialog[open]")) return;
  ev.preventDefault();
  const pane = log.closest(".pane");
  const idx = Number(pane?.dataset.pane) === 1 ? 1 : 0;
  activatePane(idx);
  const items = [
    {
      id: "copy-message",
      label: "Copy message",
      run: () => copyText(messageCopyText(msg)),
    },
  ];
  if (!msg.classList.contains("you")) {
    const tag = msg.querySelector(".tag")?.textContent?.trim();
    if (tag) {
      items.push({
        id: "copy-id",
        label: "Copy id",
        run: () => copyText(tag.startsWith("@") ? tag : `@${tag}`),
      });
    }
  }
  items.push(
    {
      id: "mark-unread",
      label: "Mark unread",
      run: () => markUnread(state.kind, state.id),
    },
    { id: "pin", label: "Pin", run: () => pinMessage(msg) },
  );
  openMenu(ev.clientX, ev.clientY, items);
}

document.addEventListener("pointerdown", (ev) => {
  const menu = document.getElementById("ctx-menu");
  if (menu && !menu.hidden && !menu.contains(ev.target)) closeMenu();
  if (!ev.target.closest(".attach-menu-wrap")) {
    document.querySelectorAll(".attach-menu").forEach((el) => {
      el.hidden = true;
    });
  }
});

document.addEventListener("scroll", closeMenu, true);
window.addEventListener("scroll", closeMenu);
