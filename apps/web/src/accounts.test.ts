import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  THIS_COMPUTER,
  accountsPath,
  addAccount,
  listAccounts,
  pickAccount,
  removeAccount,
  replaceKey,
  setDefaultAccount,
  signInCommand,
} from "./accounts";

const newHome = () => mkdtemp(join(tmpdir(), "crew-accounts-"));

test("without accounts there is only the login of this computer, and it changes nothing", async () => {
  const home = await newHome();
  expect(listAccounts(home).claude).toEqual({
    defaultId: THIS_COMPUTER,
    accounts: [{ id: THIS_COMPUTER, name: "This computer", kind: "login" }],
  });
  expect(pickAccount(home, "claude", null)).toBeUndefined();
});

test("two accounts of one CLI have their own folders", async () => {
  const home = await newHome();
  addAccount(home, "claude", { name: "Work", kind: "login" });
  addAccount(home, "claude", { name: "Work", kind: "login" });
  const [work, second] = ["work", "work-2"].map((id) => pickAccount(home, "claude", id)!);
  expect(work!.dir).not.toBe(second!.dir);
  expect(statSync(work!.dir).isDirectory()).toBe(true); // Codex stops when its folder is missing
  expect(pickAccount(home, "codex", null)).toBeUndefined();
});

test("a person without a choice gets the default account", async () => {
  const home = await newHome();
  addAccount(home, "codex", { name: "Team key", kind: "key", key: "sample-key-000-1234" });
  setDefaultAccount(home, "codex", "team-key");
  expect(pickAccount(home, "codex", null)).toMatchObject({ name: "Team key", key: "sample-key-000-1234" });
  expect(pickAccount(home, "codex", THIS_COMPUTER)).toBeUndefined();
});

test("a deleted account is an error, never another account that would pay", async () => {
  const home = await newHome();
  expect(() => pickAccount(home, "claude", "gone")).toThrow(/gone/);
});

test("the key is never in the list", async () => {
  const home = await newHome();
  addAccount(home, "opencode", { name: "Lab", kind: "key", key: "sample-key-000-1234", vendor: "openai" });
  const text = JSON.stringify(listAccounts(home));
  expect(text).not.toContain("sample-key-000-1234");
  expect(text).toContain("1234");
  expect(pickAccount(home, "opencode", "lab")?.vendor).toBe("openai");
  if (process.platform !== "win32") expect(statSync(accountsPath(home)).mode & 0o077).toBe(0);
});

test("a Claude sign-in token is not taken as a key", async () => {
  const home = await newHome();
  const token = { name: "x", kind: "key", key: "sk-ant-oat01-sample" } as const;
  expect(() => addAccount(home, "claude", token)).toThrow(/sign-in/);
  expect(() => addAccount(home, "opencode", { ...token, vendor: "anthropic" })).toThrow(/sign-in/);
  expect(() => addAccount(home, "claude", { name: "x", kind: "key", key: "" })).toThrow(/key/);
  expect(() => addAccount(home, "claude", { name: " ", kind: "login" })).toThrow(/name/);
  addAccount(home, "claude", { name: "Key", kind: "key", key: "sample-key-000-1234" });
  expect(() => replaceKey(home, "claude", "key", token.key)).toThrow(/sign-in/);
  replaceKey(home, "claude", "key", "sample-key-000-5678");
  expect(pickAccount(home, "claude", "key")?.key).toBe("sample-key-000-5678");
});

test("removing an account deletes its folder and no other", async () => {
  const home = await newHome();
  addAccount(home, "grok", { name: "A", kind: "login" });
  addAccount(home, "grok", { name: "B", kind: "login" });
  const [a, b] = [pickAccount(home, "grok", "a")!, pickAccount(home, "grok", "b")!];
  setDefaultAccount(home, "grok", "a");
  expect(() => removeAccount(home, "grok", "a")).toThrow(/default/);
  setDefaultAccount(home, "grok", THIS_COMPUTER);
  removeAccount(home, "grok", "a");
  expect([existsSync(a.dir), existsSync(b.dir)]).toEqual([false, true]);
  expect(() => removeAccount(home, "grok", THIS_COMPUTER)).toThrow();
});

test("an id that was edited by hand cannot point outside the accounts folder", async () => {
  const home = await newHome();
  mkdirSync(join(home, ".crew"), { recursive: true });
  writeFileSync(
    accountsPath(home),
    JSON.stringify({ claude: { defaultId: "computer", accounts: [{ id: "../../..", name: "x", kind: "login" }] } }),
  );
  expect(listAccounts(home).claude.accounts.length).toBe(1);
  expect(() => removeAccount(home, "claude", "../../..")).toThrow();
  expect(readFileSync(accountsPath(home), "utf8")).toContain("..");
});

test("a broken file never falls back to the login of this computer", async () => {
  const home = await newHome();
  addAccount(home, "claude", { name: "Work", kind: "login" });
  writeFileSync(accountsPath(home), "{");
  expect(() => pickAccount(home, "claude", null)).toThrow(/not valid JSON/);
  expect(() => addAccount(home, "claude", { name: "B", kind: "login" })).toThrow(/not valid JSON/);
  expect(listAccounts(home).claude.accounts.length).toBe(1);
});

test("the command to copy names the folder of the account", async () => {
  const home = await newHome();
  addAccount(home, "claude", { name: "Work", kind: "login" });
  const account = pickAccount(home, "claude", "work");
  expect(signInCommand("claude", "claude", account, "linux")).toBe(`CLAUDE_CONFIG_DIR='${account!.dir}' claude auth login`);
  expect(signInCommand("claude", "claude", account, "win32")).toBe(
    `$env:CLAUDE_CONFIG_DIR='${account!.dir}'; & 'claude' auth login`,
  );
  expect(signInCommand("codex", "codex", undefined, "linux")).toBe("codex login");
});
