// The key that opens this office, and the screen that asks for it (ADR-0077).
// Crew makes a new key at each start and hands it over in a link, after the #.

const KEY = "crew.key";
const INVITE = "crew.inviteToken";

const saved = (name) => String(localStorage.getItem(name) || "").trim();

export const inviteToken = () => saved(INVITE);

const bearer = (credential) => ({ Authorization: `Bearer ${credential}` });

/** The headers of a request to the office. With an invite you are that person, also when you have the key. */
export function withKey(headers) {
  const credential = inviteToken() || saved(KEY);
  return credential ? { ...headers, ...bearer(credential) } : { ...headers };
}

/** Whose key or invite this is, or null if the office does not know it. */
export async function whoIs(credential) {
  const res = await fetch("/api/who", { headers: bearer(credential) });
  return res.ok ? res.json() : null;
}

export function signIn(credential, { owner }) {
  localStorage.setItem(owner ? KEY : INVITE, credential);
  if (owner) localStorage.removeItem(INVITE);
}

/** You are the owner again, if this browser has the key. */
export function forgetInvite() {
  localStorage.removeItem(INVITE);
}

const keyIn = (link) => /#key=([\w-]+)/.exec(link)?.[1];

/** Out of the address bar, so that it is not on screen and not in a link you copy from there. */
function takeKeyFromAddress() {
  const key = keyIn(location.hash);
  if (!key) return false;
  signIn(key, { owner: true });
  history.replaceState(null, "", location.pathname + location.search);
  return true;
}

takeKeyFromAddress();
// The page is open and gets a new link: Crew was started again, or Crew.exe opened another project.
addEventListener("hashchange", () => takeKeyFromAddress() && location.reload());

const lock = document.getElementById("lock");
const typed = document.getElementById("lock-key");
const problem = document.getElementById("lock-problem");

/** Nothing behind this works until the office knows who you are. The way out is a reload. */
export function showLock() {
  if (!lock.open) lock.showModal();
}

lock.addEventListener("close", showLock);
// another tab got the new link
addEventListener("storage", (ev) => lock.open && ev.key === KEY && location.reload());

document.getElementById("lock-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const credential = keyIn(typed.value) ?? typed.value.trim();
  try {
    const who = await whoIs(credential);
    if (who) {
      signIn(credential, who);
      location.reload();
      return;
    }
    problem.textContent = "That does not open this office. Use the link from the latest start, or ask for a new invite.";
  } catch {
    problem.textContent = "Crew does not answer. Start it again and open the link it prints.";
  }
  problem.hidden = false;
  typed.select();
});
