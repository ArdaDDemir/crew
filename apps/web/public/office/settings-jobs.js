// Settings: models for small jobs.

import { api } from "./api.js";
import { toast } from "./dom.js";
import { fillImplPicker, readImplPicker } from "./model-picker.js";

function jobFromPicker(select) {
  const impl = readImplPicker(select);
  return {
    model: impl.harness ? "" : impl.model,
    botId: null,
    harness: impl.harness,
    harnessModel: impl.harness ? impl.harnessModel || "" : null,
  };
}

export async function fillJobs() {
  let jobs = {
    title: { model: "", botId: null, harness: null, harnessModel: null },
    compact: { model: "", botId: null, harness: null, harnessModel: null },
    vision: { model: "", botId: null, harness: null, harnessModel: null },
    read: { model: "", botId: null, harness: null, harnessModel: null },
  };
  try {
    jobs = await (await api("/api/jobs")).json();
  } catch {
    /* defaults */
  }
  const row = (el, job, blank) =>
    fillImplPicker(el, job?.model ?? "", job?.harness, blank, job?.harnessModel, true);
  row(document.getElementById("job-title-model"), jobs.title, "Default");
  row(document.getElementById("job-compact-bot"), jobs.compact, "Default");
  row(document.getElementById("job-vision-bot"), jobs.vision, "Off");
  row(document.getElementById("job-read-bot"), jobs.read, "Off");
}

async function persistJobs() {
  const body = {
    title: jobFromPicker(document.getElementById("job-title-model")),
    compact: jobFromPicker(document.getElementById("job-compact-bot")),
    vision: jobFromPicker(document.getElementById("job-vision-bot")),
    read: jobFromPicker(document.getElementById("job-read-bot")),
  };
  await api("/api/jobs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
for (const id of ["job-title-model", "job-compact-bot", "job-vision-bot", "job-read-bot"]) {
  document.getElementById(id)?.addEventListener("change", () => {
    persistJobs().catch((err) => toast(String(err)));
  });
}
