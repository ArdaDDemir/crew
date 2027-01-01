// When each step of a replay happens. No page code here, so it can be tested alone.

/** How long a step stays alone on screen, before the time that really passed is added. */
const HOLD = { start: 350, thinking: 1000, tool: 1100, ask: 1700, receipt: 700, end: 50 };
const OTHER = 900;
/** The most that a real wait may add. Ten minutes of work should not take ten minutes to watch. */
const MAX_WAIT = 1200;

/** A bubble types about 45 letters a second, and shows at most 160. */
function readingTime(text) {
  return 1300 + 24 * Math.min(String(text ?? "").length, 160);
}

function holdOf(row) {
  return row.type === "message" ? readingTime(row.text) : (HOLD[row.type] ?? OTHER);
}

function realGap(a, b) {
  return Math.max(0, Date.parse(b?.ts) - Date.parse(a?.ts)) || 0;
}

/** Splits a thread into jobs: a message of yours and everything it set off. */
export function jobsIn(rows) {
  const jobs = [];
  for (const row of rows) {
    const yours = row.type === "message" && row.who === "you";
    if (yours || !jobs.length) jobs.push([]);
    jobs.at(-1).push(row);
  }
  return jobs;
}

/** The replies of people who worked together are logged after all of them ended. Until then they are still writing. */
function stillToSpeak(job, i) {
  const next = job.slice(i + 1).find((row) => row.botId === job[i].botId);
  return next?.type === "message";
}

/** `steps` with their time on the film, its `length`, and how long the work took for `real`. */
export function planJob(rows) {
  const job = rows.filter((row, i) => row.type !== "end" || !stillToSpeak(rows, i));
  let at = 0;
  const steps = job.map((row, i) => {
    const step = { at, row };
    at += holdOf(row) + (i + 1 < job.length ? Math.min(realGap(row, job[i + 1]) / 10, MAX_WAIT) : 0);
    return step;
  });
  return { steps, length: at, real: realGap(rows[0], rows.at(-1)) };
}

/** Milliseconds as 1:05. */
export function clock(ms) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
