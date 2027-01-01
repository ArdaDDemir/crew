// Calls to the local server, and its errors in plain words.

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

export function inviteToken() {
  return String(localStorage.getItem("crew.inviteToken") || "").trim();
}

export function inviteHeaders(extra) {
  const headers = extra instanceof Headers
    ? Object.fromEntries(extra.entries())
    : { ...(extra || {}) };
  const token = inviteToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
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

export async function api(path, opts) {
  const next = { ...(opts || {}) };
  next.headers = inviteHeaders(next.headers);
  const res = await fetch(path, next);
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
