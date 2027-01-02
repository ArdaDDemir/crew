import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  asSkillDoc,
  assertBotId,
  assertSlug,
  isPermissionMode,
  isSlug,
  parseSkillMd,
  skillSlug,
  type BotPatch,
  type BotRecord,
  type ChannelPatch,
  type ChannelRecord,
  mergeDefined,
  type PermissionMode,
  type Workspace,
} from "@crew/core";
import { foldersIn } from "./folders";

export { FolderWatch } from "./folder-watch";

type ChannelFile = {
  id: string;
  title?: string;
  icon?: string;
  leadBotId?: string;
  memberBotIds: string[];
  permissionMode: PermissionMode;
  folders?: string[];
};

type BotFile = {
  id: string;
  name: string;
  model?: string;
  fallbackModel?: string;
  titleModel?: string;
  icon?: string;
  harness?: string | null;
  harnessModel?: string | null;
  harnessAccount?: string | null;
  effort?: string;
};

const at = (path: string) => lstatSync(path, { throwIfNoEntry: false });

/** Links do not count: one in `.crew` could bring any file of this computer into a prompt (ADR-0079). */
function textIn(dir: string, name: string): string {
  const path = join(dir, name);
  return at(path)?.isFile() ? readFileSync(path, "utf8") : "";
}

function parsed<T>(dir: string, name: string, json: string): T {
  try {
    return JSON.parse(json) as T;
  } catch (err) {
    throw new Error(`${join(dir, name)} is not valid JSON: ${(err as Error).message}`);
  }
}

/** In place of a link, not through it: people write their own soul and skills. */
function put(dir: string, name: string, text: string): void {
  const path = join(dir, name);
  if (at(path)?.isSymbolicLink()) rmSync(path);
  writeFileSync(path, text);
}

/** By the name in the file or the name of its folder. */
function named(name: string) {
  let want = name.toLowerCase();
  try {
    want = skillSlug(name);
  } catch {
    /* as written */
  }
  return (skill: { name: string; folder: string }) => skill.name.toLowerCase() === want || skill.folder === want;
}

function refuseLink(dir: string): void {
  if (at(dir)?.isSymbolicLink()) throw new Error(`${dir} is a link. Crew does not follow links in .crew.`);
}

export class FsWorkspace implements Workspace {
  constructor(private readonly root: string) {
    for (const kind of ["bots", "channels"]) refuseLink(join(root, kind)); // or the office would look empty
  }

  /** The folder of one person or room. An id from a request is a name, not a path to another folder. */
  private folder(kind: "bots" | "channels", id: string): string | undefined {
    const dir = isSlug(id) ? join(this.root, kind, id) : undefined;
    return dir && at(dir)?.isDirectory() ? dir : undefined;
  }

  private makeFolder(...names: string[]): string {
    let dir = this.root;
    for (const name of names) {
      dir = join(dir, name);
      refuseLink(dir);
    }
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  addBot(bot: BotRecord): void {
    assertBotId(bot.id);
    if (this.getBot(bot.id)) throw new Error(`bot exists: ${bot.id}`);
    const dir = this.makeFolder("bots", bot.id);
    const file: BotFile = {
      id: bot.id,
      name: bot.name,
      model: bot.model,
      fallbackModel: bot.fallbackModel,
      titleModel: bot.titleModel,
      icon: bot.icon,
      harness: bot.harness ?? null,
      harnessModel: bot.harnessModel ?? null,
      harnessAccount: bot.harnessAccount ?? null,
      effort: bot.effort,
    };
    put(dir, "bot.json", `${JSON.stringify(file, null, 2)}\n`);
    put(dir, "SOUL.md", bot.soul?.trim() ? bot.soul : `# ${bot.name}\n\nYou are ${bot.name} (${bot.id}).\n`);
    put(dir, "AGENTS.md", bot.standingOrders ?? "");
    mkdirSync(join(dir, "skills"), { recursive: true });
  }

  getBot(id: string): BotRecord | undefined {
    const dir = this.folder("bots", id);
    const json = dir && textIn(dir, "bot.json");
    if (!json) return undefined;
    return {
      ...parsed<BotRecord>(dir, "bot.json", json),
      id,
      soul: textIn(dir, "SOUL.md"),
      standingOrders: textIn(dir, "AGENTS.md"),
      skills: this.skillsIn(dir).map(({ name, description }) => ({ name, description })),
    };
  }

  listBots(): BotRecord[] {
    return foldersIn(join(this.root, "bots"))
      .map((id) => this.getBot(id))
      .filter((b): b is BotRecord => b !== undefined);
  }

  addChannel(channel: ChannelRecord): void {
    assertSlug(channel.id);
    if (this.getChannel(channel.id)) throw new Error(`channel exists: ${channel.id}`);
    for (const id of channel.memberBotIds) {
      if (!this.getBot(id)) {
        throw new Error(`unknown bot: ${id}`);
      }
    }
    if (channel.leadBotId && !this.getBot(channel.leadBotId)) {
      throw new Error(`unknown bot: ${channel.leadBotId}`);
    }
    const dir = this.makeFolder("channels", channel.id);
    const file: ChannelFile = {
      id: channel.id,
      title: channel.title,
      icon: channel.icon,
      leadBotId: channel.leadBotId,
      memberBotIds: channel.memberBotIds,
      permissionMode: channel.permissionMode,
      folders: channel.folders,
    };
    put(dir, "channel.json", `${JSON.stringify(file, null, 2)}\n`);
    put(dir, "RULES.md", channel.rules ?? "");
    put(dir, "CONTEXT.md", channel.context ?? "");
  }

  getChannel(id: string): ChannelRecord | undefined {
    const dir = this.folder("channels", id);
    const json = dir && textIn(dir, "channel.json");
    if (!json) return undefined;
    const channel = parsed<ChannelRecord>(dir, "channel.json", json);
    const mode = channel.permissionMode ?? "auto-accept";
    return {
      ...channel,
      id,
      permissionMode: isPermissionMode(mode) ? mode : "supervised", // a word we do not know allows nothing
      rules: textIn(dir, "RULES.md"),
      context: textIn(dir, "CONTEXT.md"),
    };
  }

  setChannelMode(id: string, mode: PermissionMode): void {
    this.updateChannel(id, { permissionMode: mode });
  }

  updateBot(id: string, patch: BotPatch): BotRecord {
    const bot = this.getBot(id);
    if (!bot) throw new Error(`unknown bot: ${id}`);
    const dir = join(this.root, "bots", id);
    const next: BotRecord = mergeDefined(bot, patch);
    const file: BotFile = {
      id: next.id,
      name: next.name,
      model: next.model,
      fallbackModel: next.fallbackModel,
      titleModel: next.titleModel,
      icon: next.icon,
      harness: next.harness ?? null,
      harnessModel: next.harnessModel ?? null,
      harnessAccount: next.harnessAccount ?? null,
      effort: next.effort,
    };
    put(dir, "bot.json", `${JSON.stringify(file, null, 2)}\n`);
    if (patch.soul !== undefined) put(dir, "SOUL.md", patch.soul);
    if (patch.standingOrders !== undefined) put(dir, "AGENTS.md", patch.standingOrders);
    return this.getBot(id)!;
  }

  addSkill(
    botId: string,
    skill: { name: string; description: string; body?: string },
  ): void {
    if (!this.getBot(botId)) throw new Error(`unknown bot: ${botId}`);
    const doc = asSkillDoc({
      name: skill.name,
      description: skill.description,
      body: skill.body ?? "",
    });
    const dir = this.makeFolder("bots", botId, "skills", doc.name);
    put(dir, "SKILL.md", doc.markdown);
  }

  getSkill(botId: string, name: string) {
    const skill = this.skillsIn(this.folder("bots", botId)).find(named(name));
    return skill && asSkillDoc(skill);
  }

  removeSkill(botId: string, name: string): void {
    if (!this.getBot(botId)) throw new Error(`unknown bot: ${botId}`);
    const skill = this.skillsIn(this.folder("bots", botId)).find(named(name));
    if (!skill) throw new Error(`unknown skill: ${botId}/${name}`);
    rmSync(skill.dir, { recursive: true, force: true });
  }

  updateChannel(id: string, patch: ChannelPatch): ChannelRecord {
    const channel = this.getChannel(id);
    if (!channel) throw new Error(`unknown channel: ${id}`);
    const next: ChannelRecord = mergeDefined(channel, patch);
    if (next.memberBotIds) {
      for (const botId of next.memberBotIds) {
        if (!this.getBot(botId)) throw new Error(`unknown bot: ${botId}`);
      }
    }
    const dir = join(this.root, "channels", id);
    const file: ChannelFile = {
      id: next.id,
      title: next.title,
      icon: next.icon,
      leadBotId: next.leadBotId,
      memberBotIds: next.memberBotIds,
      permissionMode: next.permissionMode,
      folders: next.folders,
    };
    put(dir, "channel.json", `${JSON.stringify(file, null, 2)}\n`);
    if (patch.rules !== undefined) put(dir, "RULES.md", patch.rules);
    if (patch.context !== undefined) put(dir, "CONTEXT.md", patch.context);
    return this.getChannel(id)!;
  }

  private skillsIn(bot: string | undefined) {
    const skills = bot ? join(bot, "skills") : "";
    return foldersIn(skills).flatMap((folder) => {
      const dir = join(skills, folder);
      const text = textIn(dir, "SKILL.md");
      if (!text) return [];
      const { name, description, body } = parseSkillMd(text);
      return [{ dir, folder, name: name || folder, description, body }];
    });
  }

  listChannels(): ChannelRecord[] {
    return foldersIn(join(this.root, "channels"))
      .map((id) => this.getChannel(id))
      .filter((c): c is ChannelRecord => c !== undefined);
  }

  removeBot(id: string): void {
    if (!this.getBot(id)) throw new Error(`unknown bot: ${id}`);
    for (const ch of this.listChannels()) {
      const members = ch.memberBotIds ?? [];
      if (!members.includes(id) && ch.leadBotId !== id) continue;
      const memberBotIds = members.filter((b) => b !== id);
      const leadBotId = ch.leadBotId === id ? memberBotIds[0] : ch.leadBotId;
      this.updateChannel(ch.id, { memberBotIds, leadBotId });
    }
    rmSync(join(this.root, "bots", id), { recursive: true, force: true });
  }

  removeChannel(id: string): void {
    if (!this.getChannel(id)) throw new Error(`unknown channel: ${id}`);
    rmSync(join(this.root, "channels", id), { recursive: true, force: true });
  }
}
