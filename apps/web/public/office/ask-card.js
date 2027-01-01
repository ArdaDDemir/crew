// The card that asks for permission.

import { api } from "./api.js";
import { ico } from "./dom.js";
import { displayName } from "./people.js";
import { setActivity, toolLabel } from "./run.js";
import { pinBottom } from "./scroll.js";
import { els } from "./state.js";
import { addMessage } from "./turns.js";

function askLabel(tool, args) {
  if (tool === "apply_patch") return `edit ${args?.path ?? "a file"}`;
  if (tool === "shell") return `run ${args?.command ?? "a command"}`;
  return `use ${toolLabel(tool, args)}`;
}

export function showAsk(row) {
  const li = document.createElement("li");
  li.className = "ask-card";
  const label = document.createElement("span");
  label.textContent = `${displayName(row.botId)} wants to ${askLabel(row.tool, row.args)}`;
  setActivity(row.botId, "Waiting for you");
  const allow = document.createElement("button");
  allow.type = "button";
  allow.className = "primary";
  allow.append(ico("check"), document.createTextNode("Allow"));
  const always = document.createElement("button");
  always.type = "button";
  always.className = "ghost";
  always.textContent = "Always";
  const deny = document.createElement("button");
  deny.type = "button";
  deny.className = "danger";
  deny.append(ico("x"), document.createTextNode("Deny"));
  const send = (decision) => {
    allow.disabled = true;
    always.disabled = true;
    deny.disabled = true;
    // before the request: the stream may settle this person before the reply lands
    setActivity(row.botId, "Working");
    api("/api/permission", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, id: row.id }),
    }).then(() => li.remove()).catch((err) => {
      addMessage({ who: "error", text: String(err), kind: "error" });
    });
  };
  allow.onclick = () => send("allow");
  always.onclick = () => send("always");
  deny.onclick = () => send("deny");
  li.append(label, allow, always, deny);
  els.log.append(li);
  pinBottom();
}
