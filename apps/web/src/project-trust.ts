/**
 * What may happen on this computer without a question comes from files in the project, and a project can
 * be someone else's. So the owner agrees to those settings first, and again when one is added (ADR-0078).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadAlways, type AlwaysRule, type BotRecord, type ChannelPatch, type ChannelRecord } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import { projectPowers, type Power } from "./project-powers";

/** A project on this computer, and the home folder of the person who opened it. */
export type Project = { cwd: string; home: string };

export const NOT_AGREED = "Nobody works here yet. The owner has to agree to the settings of this project first.";
/** For the terminal that the office was started from. */
export const HOW_TO_AGREE = "Nobody works here until you agree to the settings of this project. Open the link, or run  crew trust";

/** In the home folder, where a project cannot write its own answer. */
function agreedPath({ cwd, home }: Project): string {
  let folder = resolve(cwd);
  try {
    folder = realpathSync.native(folder);
  } catch {
    /* not there yet */
  }
  if (process.platform === "win32") folder = folder.toLowerCase();
  return join(home, ".crew", "trust", `${createHash("sha256").update(folder, "utf8").digest("hex")}.json`);
}

function agreedIds(at: Project): string[] {
  try {
    const { agreed } = JSON.parse(readFileSync(agreedPath(at), "utf8")) as { agreed: unknown[] };
    return agreed.map(String);
  } catch {
    return []; // never asked, or not readable: ask
  }
}

function saveAgreed(at: Project, ids: Iterable<string>): void {
  const path = agreedPath(at);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify({ project: at.cwd, agreed: [...ids] }, null, 2)}\n`, { mode: 0o600 });
}

/** True once the owner has agreed to something here. What waits after that is new. */
export function agreedBefore(at: Project): boolean {
  return agreedIds(at).length > 0;
}

/** The settings that the owner has not agreed to. While there are any, nobody works. */
export function waiting(at: Project): Power[] {
  const powers = projectPowers(at.cwd);
  if (!powers.length) return powers;
  const agreed = new Set(agreedIds(at));
  return powers.filter((power) => !agreed.has(power.id));
}

/** The owner agrees to these. By id, because something may have been added since they read the list. */
export function agree(at: Project, ids: string[]): void {
  const here = new Set(projectPowers(at.cwd).map((power) => power.id));
  saveAgreed(at, new Set([...agreedIds(at), ...ids].filter((id) => here.has(id))));
}

/** For an office that a script has just made: there is nobody else's setting in it. */
export function agreeToAll(at: Project): void {
  agree(at, projectPowers(at.cwd).map((power) => power.id));
}

/** The rules that answer for the owner. None while something waits: a person can have written one a moment ago. */
export function agreedRules(at: Project): AlwaysRule[] {
  return waiting(at).length ? [] : loadAlways(join(at.cwd, ".crew"));
}

/** Runs a change that Crew itself makes. What it adds needs no question, and what it takes away is not agreed to any more. */
export function ownChange<T>(at: Project, change: () => T): T {
  const ids = () => new Set(projectPowers(at.cwd).map((power) => power.id));
  const before = ids();
  const result = change();
  const after = ids();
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
