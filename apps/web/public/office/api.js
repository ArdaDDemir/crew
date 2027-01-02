// Calls to the local server, and its errors in plain words.

import { showLock, withKey } from "./key.js";

export function shortenChatError(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return raw;
  const jsonAt = raw.indexOf("{");
  if (jsonAt >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonAt));
      const who = parsed.error?.metadata?.provider_name;
      if (parsed.error?.code === 429 || /rate-limit/i.test(raw)) {
        return `429 rate-limited${who ? ` via ${who}` : ""}. Free shared pool is full. Wait 30–60s, tag one bot, or switch model.`;
      }
      const msg = parsed.error?.message;
      if (typeof msg === "string" && msg.trim()) {
        return `${raw.slice(0, jsonAt).trim()} ${msg}`.trim().slice(0, 220);
      }
    } catch {
      /* not JSON */
    }
  }
  if (/429|rate-limit/i.test(raw)) {
    return "429 rate-limited. Free shared pool is full. Wait 30–60s, tag one bot, or switch model.";
  }
  if (jsonAt >= 0) return raw.replace(/\s+/g, " ").slice(0, 220);
  return raw.length > 400 ? `${raw.slice(0, 400)}…` : raw;
}

function httpErrorMessage(raw) {
  try {
    const data = JSON.parse(raw);
    if (data && typeof data.error === "string" && data.error.trim()) return data.error.trim();
  } catch {
    /* not json */
  }
  return raw;
}

/** The one way from the page to the office: every request needs the key. */
export async function call(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: withKey(opts.headers) });
  if (res.status === 401) showLock();
  return res;
}

/** The same, and an answer that is not OK is an error. */
export async function api(path, opts) {
  const res = await call(path, opts);
  if (!res.ok) throw new Error(httpErrorMessage((await res.text()) || res.statusText));
  return res;
}

export function connectionLostMessage(err) {
  const text = String(err?.message || err);
  if (/network error|failed to fetch|networkerror|load failed/i.test(text)) {
    return "Connection to the office was lost. The turn may still have finished — reload (Ctrl+R) or reopen Crew to check.";
  }
  return text;
}
