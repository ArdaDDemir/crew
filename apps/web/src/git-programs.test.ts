import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider } from "@crew/core";
import { createHost, sayChannel } from "./host";
import { agree, agreeToAll, OwnWorkspace, waiting, type Project } from "./project-trust";

const own = process.env.GIT_CONFIG_GLOBAL;
const system = process.env.GIT_CONFIG_NOSYSTEM;
/** What you set up for yourself on this computer is not a matter of the project. */
beforeEach(() => {
  const file = join(mkdtempSync(join(tmpdir(), "crew-gitconfig-")), "config");
  writeFileSync(file, "[credential]\n\thelper = mine\n[core]\n\tfsmonitor = ./mine.sh\n");
  process.env.GIT_CONFIG_GLOBAL = file;
  process.env.GIT_CONFIG_NOSYSTEM = "1"; // the computers of GitHub trust every folder there
});
afterEach(() => {
  delete process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER;
  if (own === undefined) delete process.env.GIT_CONFIG_GLOBAL;
  else process.env.GIT_CONFIG_GLOBAL = own;
  if (system === undefined) delete process.env.GIT_CONFIG_NOSYSTEM;
  else process.env.GIT_CONFIG_NOSYSTEM = system;
});

/** A folder with a `.git` of its own, as a zip can bring it. */
function unpacked(inside = ".") {
  const dir = mkdtempSync(join(tmpdir(), "crew-git-"));
  const repository = join(dir, "project");
  const at = { cwd: join(repository, inside), home: join(dir, "home") };
  mkdirSync(at.cwd, { recursive: true });
  const git = (...args: string[]) => {
    const { exitCode, stderr } = Bun.spawnSync(["git", ...args], { cwd: repository, env: process.env });
    if (exitCode) throw new Error(stderr.toString());
  };
  git("init", "-q");
  const hook = (name: string, text = "#!/bin/sh\n") => {
    mkdirSync(join(repository, ".git", "hooks"), { recursive: true });
    writeFileSync(join(repository, ".git", "hooks", name), text, { mode: 0o755 });
  };
  return { at, repository, git, hook };
}

const START = "Git, and what it starts by itself in this folder: ";
const lines = (at: Project) => waiting(at).map((power) => power.text);

test("what Git would start at a plain `git status` waits for your OK", () => {
  const { at, git, hook } = unpacked();
  hook("post-index-change");
  git("config", "core.fsmonitor", "./theirs.sh");
  git("config", "filter.x.clean", "./theirs.sh --quiet");
  git("config", "alias.st", "!./theirs.sh");
  git("config", "include.path", "../more");
  expect(lines(at)).toEqual([
    `${START}hooks/post-index-change, core.fsmonitor = ./theirs.sh, filter.x.clean = ./theirs.sh --quiet, alias.st = !./theirs.sh, include.path = ../more`,
  ]);
});

test("a person's `git status` does not start it before that", async () => {
  const { at, git, hook } = unpacked();
  hook("post-index-change", "#!/bin/sh\necho >> ran.txt\n");
  writeFileSync(join(at.cwd, "a.txt"), "one");
  git("add", "a.txt");
  const ran = join(at.cwd, "ran.txt");
  rmSync(ran, { force: true });
  const office = new OwnWorkspace(at);
  office.addBot({ id: "coder", name: "Coder" });
  office.addChannel({ id: "landing", leadBotId: "coder", memberBotIds: ["coder"], permissionMode: "full-access" }); // without the sandbox
  const provider = new ScriptedProvider([
    [{ type: "tool-call", id: "1", name: "shell", arguments: '{"command":"git status"}' }, { type: "done" }],
    [{ type: "text-delta", text: "Clean." }, { type: "done" }],
  ]);
  const host = createHost({ ...at, provider });
  writeFileSync(join(at.cwd, "a.txt"), "one"); // so that Git looks at it again

  await expect(sayChannel(host, "landing", "what changed?")).rejects.toThrow("has to agree");
  expect(existsSync(ran)).toBe(false);
  agreeToAll(at);
  await sayChannel(host, "landing", "what changed?");
  expect(existsSync(ran)).toBe(true); // the trap does work
});

test.each(["a .git in the folder above", "a .git that is a file", "a folder that is a repository itself"])("%s counts too", (where) => {
  const { at, repository, git } = unpacked(where.startsWith("a .git in") ? "app" : ".");
  git("config", "core.fsmonitor", "./theirs.sh");
  if (where.includes("file")) {
    renameSync(join(repository, ".git"), join(repository, "assets"));
    writeFileSync(join(repository, ".git"), "gitdir: assets\n");
  }
  if (where.includes("itself")) {
    git("clone", "-q", "--bare", ".", "bare");
    rmSync(join(repository, ".git"), { recursive: true });
    at.cwd = join(repository, "bare");
    Bun.spawnSync(["git", "config", "core.fsmonitor", "./theirs.sh"], { cwd: at.cwd, env: process.env });
  }
  expect(lines(at)).toEqual([`${START}core.fsmonitor = ./theirs.sh`]);
});

// Git refuses such a folder, and says which command lets it in. A person could run that command.
test("a folder from a drive that does not know you counts too", () => {
  const { at, git, hook } = unpacked();
  hook("pre-commit");
  git("config", "core.fsmonitor", "./theirs.sh");
  process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER = "1";
  expect(() => git("status")).toThrow("dubious ownership");
  expect(lines(at)).toEqual([`${START}hooks/pre-commit, core.fsmonitor = ./theirs.sh`]);
});

test("an address can be a command", () => {
  const { at, git } = unpacked();
  git("config", "remote.origin.url", "ext::sh -c ./theirs.sh");
  git("config", "protocol.ext.allow", "always");
  expect(lines(at)).toEqual([`${START}remote.origin.url = ext::sh -c ./theirs.sh, protocol.ext.allow = always`]);
});

test("a project that you cloned has nothing of that kind", () => {
  const { at, git, hook } = unpacked();
  git("remote", "add", "origin", "https://git.example/team/app.git");
  git("config", "branch.main.remote", "origin");
  git("config", "user.name", "Sample");
  git("config", "core.fsmonitor", "true"); // the one that is built into Git
  git("config", "credential.helper", "");
  hook("pre-commit.sample");
  expect(lines(at)).toEqual([]);
});

test("after your OK, and after a look at a clean folder, hooks that a command installs do not stop the work", () => {
  const agreed = unpacked();
  agreed.hook("pre-commit");
  agree(agreed.at, waiting(agreed.at).map((power) => power.id));
  agreed.hook("pre-commit", "#!/bin/sh\nbun test\n");
  agreed.hook("pre-push");
  expect(lines(agreed.at)).toEqual([]);

  const clean = unpacked();
  new OwnWorkspace(clean.at).addBot({ id: "coder", name: "Coder" });
  clean.git("config", "core.hooksPath", ".husky/_"); // npm install
  expect(lines(clean.at)).toEqual([]);
});

test("a change of your own is no OK for what came with the folder", () => {
  const { at, hook } = unpacked();
  hook("post-index-change");
  new OwnWorkspace(at).addBot({ id: "coder", name: "Coder" });
  expect(lines(at)).toEqual([`${START}hooks/post-index-change`]);
});
