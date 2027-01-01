// Pinned messages.

import { els, state } from "./state.js";

function pinStorageKey(kind, id) {
  return `crew.pins:${kind}:${id}`;
}

function loadPins(kind, id) {
  try {
    const raw = sessionStorage.getItem(pinStorageKey(kind, id));
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function renderPinStrip() {
  const strip = els.pinStrip;
  if (!strip) return;
  const pins = state.id ? loadPins(state.kind, state.id) : [];
  if (!pins.length) {
    strip.hidden = true;
    strip.replaceChildren();
    return;
  }
  strip.hidden = false;
  const label = document.createElement("span");
  label.className = "pin-label";
  label.textContent = "Pinned";
  strip.replaceChildren(label);
  for (const pin of pins) {
    const chip = document.createElement("span");
    chip.className = "pin-text";
    chip.textContent = String(pin.text || "").replace(/\s+/g, " ").slice(0, 80);
    if (pin.who) chip.title = pin.who;
    strip.append(chip);
  }
}

export function messageCopyText(msg) {
  const copy = msg.querySelector(".copy");
  if (!copy) return "";
  if (copy.dataset.raw) return copy.dataset.raw;
  const retry = copy.querySelector(".retry");
  let text = copy.textContent || "";
  if (retry) text = text.replace(retry.textContent || "", "");
  return text.trim();
}

export function pinMessage(msg) {
  const text = messageCopyText(msg);
  const tag = msg.querySelector(".tag")?.textContent?.trim();
  const who = msg.classList.contains("you")
    ? "you"
    : tag
      ? tag.replace(/^@/, "")
      : (msg.querySelector(".who")?.childNodes[0]?.textContent || "").trim();
  const pins = loadPins(state.kind, state.id);
  pins.unshift({ text, who, ts: Date.now() });
  sessionStorage.setItem(
    pinStorageKey(state.kind, state.id),
    JSON.stringify(pins.slice(0, 20)),
  );
  renderPinStrip();
}
