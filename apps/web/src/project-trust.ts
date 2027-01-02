/**
 * What may happen on this computer without a question comes from files in the project, and a project can
 * be someone else's. So the owner agrees to those settings first, and again when one is added (ADR-0078).
 */
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadAlways, type AlwaysRule, type BotRecord, type ChannelPatch, type ChannelRecord } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import { writeJson } from "./json-file";
import { GIT, gitPower, projectPowers, type Power } from "./project-powers";

/** A project on this computer, and the home folder of the person who opened it. */
export type Project = { cwd: string; home: string };

export const NOT_AGREED = "Nobody works here yet. The owner has to agree to the settings of this project first.";
/** For the terminal that the office was started from. */
export const HOW_TO_AGREE = "Nobody works here until you agree to the settings of this project. Open the link, or run  crew trust";

/** One name for the folder of a project, however it was opened. */
export function projectId(cwd: string): string {
  let folder = resolve(cwd);
  try {
    folder = realpathSync.native(folder);
  } catch {
    /* not there yet */
  }
  if (process.platform === "win32") folder = folder.toLowerCase();
  return createHash("sha256").update(folder, "utf8").digest("hex");
}

/** In the home folder, where a project cannot write its own answer. */
function agreedPath({ cwd, home }: Project): string {
  return join(home, ".crew", "trust", `${projectId(cwd)}.json`);
}

function agreedIds(at: Project): string[] {
  try {
    const { agreed } = JSON.parse(readFileSync(agreedPath(at), "utf8")) as { agreed: unknown[] };
    return agreed.map(String);
  } catch {
    return []; // never asked, or not readable: ask
  }
}

/** Crew knows this folder from now on. If Git started nothing in it so far, what comes later needs no OK. */
function saveAgreed(at: Project, ids: Iterable<string>): void {
  const agreed = new Set(ids);
  if (!agreed.has(GIT) && !gitPower(at.cwd).length) agreed.add(GIT);
  writeJson(agreedPath(at), { project: at.cwd, agreed: [...agreed] });
}

/** True once the owner has agreed to something here. What waits after that is new. */
export function agreedBefore(at: Project): boolean {
  return agreedIds(at).length > 0;
}

/**
 * The settings that the owner has not agreed to. While there are any, nobody works. What Git starts counts
 * only in a folder that is new to Crew: later it comes from a command that was allowed, such as the hooks
 * that `npm install` sets up (ADR-0085).
 */
export function waiting(at: Project): Power[] {
  const agreed = new Set(agreedIds(at));
  const powers = projectPowers(at.cwd).filter((power) => !agreed.has(power.id));
  return agreed.has(GIT) ? powers : [...gitPower(at.cwd), ...powers];
}

/** For the start of Crew. A file that is not readable must not keep the office shut: the work stops at it later. */
export function isAgreed(at: Project): boolean {
  try {
    return !waiting(at).length;
  } catch {
    return false;
  }
}

/** The owner agrees to these. By id, because something may have been added since they read the list. */
export function agree(at: Project, ids: string[]): void {
  const here = new Set([GIT, ...projectPowers(at.cwd).map((power) => power.id)]);
  saveAgreed(at, [...agreedIds(at), ...ids].filter((id) => here.has(id)));
}

/** For an office that a script has just made: there is nobody else's setting in it. */
export function agreeToAll(at: Project): void {
  agree(at, waiting(at).map((power) => power.id));
}

/** The rules that answer for the owner. None while something waits: a person can have written one a moment ago. */
export function agreedRules(at: Project): AlwaysRule[] {
  return waiting(at).length ? [] : loadAlways(join(at.cwd, ".crew"));
}

const NOT_FOR_GIT = `# Made by Crew: keys, private messages, and the browser of the people.
# Take a line away to share that file with your team.
config.json
mcp.json
discord.json
humans.json
dm-prefs.json
logs/
browser/
`;

function keepOutOfGit(cwd: string): void {
  try {
    writeFileSync(join(cwd, ".crew", ".gitignore"), NOT_FOR_GIT, { flag: "wx" });
  } catch {
    /* there is one already, or nothing to keep out yet */
  }
}

/** Runs a change that Crew itself makes. What it adds needs no question, and what it takes away is not agreed to any more. */
export function ownChange<T>(at: Project, change: () => T): T {
  const ids = () => new Set(projectPowers(at.cwd).map((power) => power.id));
  const before = ids();
  const result = change();
  const after = ids();
  keepOutOfGit(at.cwd);
  if (after.symmetricDifference(before).size) {
    const kept = new Set(agreedIds(at)).difference(before.difference(after));
    saveAgreed(at, kept.union(after.difference(before)));
  }
  return result;
}

/** People and rooms as Crew changes them: for the owner, or for a person whose tool was allowed. */
export class OwnWorkspace extends FsWorkspace {
  constructor(private readonly at: Project) {
    super(join(at.cwd, ".crew"));
  }

  override addBot(bot: BotRecord): void {
    ownChange(this.at, () => super.addBot(bot));
  }

  override addChannel(channel: ChannelRecord): void {
    ownChange(this.at, () => super.addChannel(channel));
  }

  override updateChannel(id: string, patch: ChannelPatch): ChannelRecord {
    return ownChange(this.at, () => super.updateChannel(id, patch));
  }
}
