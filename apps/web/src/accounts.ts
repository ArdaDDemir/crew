import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  HARNESS_KINDS,
  OPENCODE_VENDORS,
  accountEnv,
  homeVar,
  signInArgv,
  withEnv,
  type HarnessAccount,
  type HarnessKind,
  type OpencodeVendor,
} from "@crew/provider-harness";
import { maskKey } from "./config";
import { writeJson } from "./json-file";
import { runCli } from "./providers";

/**
 * Accounts of the CLIs, for this user on this computer (ADR-0073). An account is
 * a folder that the CLI itself fills, and maybe an API key. Crew never opens
 * what a sign-in leaves in the folder.
 */

export const THIS_COMPUTER = "computer";

type Account = { id: string; name: string; kind: "login" | "key"; key?: string; vendor?: OpencodeVendor };
type Slot = { defaultId: string; accounts: Account[] };
type AccountsFile = Record<HarnessKind, Slot>;

export type NewAccount = { name: string; kind: "login" | "key"; key?: string; vendor?: string };
export type PickedAccount = HarnessAccount & { name: string };

const SAFE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function accountsPath(home: string): string {
  return join(home, ".crew", "accounts.json");
}

function folderOf(home: string, kind: HarnessKind, id: string): string {
  return join(home, ".crew", "accounts", kind, id);
}

function asVendor(raw: unknown): OpencodeVendor {
  return typeof raw === "string" && Object.hasOwn(OPENCODE_VENDORS, raw) ? (raw as OpencodeVendor) : "opencode";
}

function asAccount(raw: Partial<Account> | null, kind: HarnessKind): Account | undefined {
  if (!raw || !SAFE_ID.test(String(raw.id)) || raw.id === THIS_COMPUTER) return undefined;
  const account: Account = { id: raw.id!, name: String(raw.name || raw.id), kind: raw.kind === "key" ? "key" : "login" };
  if (account.kind === "key") {
    account.key = String(raw.key ?? "");
    if (kind === "opencode") account.vendor = asVendor(raw.vendor);
  }
  return account;
}

/** A file that cannot be read stops what depends on it, or the wrong account would pay. Only the list goes on. */
function load(home: string, lenient = false): AccountsFile {
  let saved: Partial<AccountsFile> = {};
  try {
    if (existsSync(accountsPath(home))) saved = JSON.parse(readFileSync(accountsPath(home), "utf8"));
  } catch {
    if (!lenient) throw new Error(`${accountsPath(home)} is not valid JSON. Repair it or delete it.`);
  }
  const slot = (kind: HarnessKind): Slot => {
    const rows = Array.isArray(saved[kind]?.accounts) ? saved[kind].accounts : [];
    return {
      defaultId: String(saved[kind]?.defaultId || THIS_COMPUTER),
      accounts: rows.map((row) => asAccount(row, kind)).filter((row) => row !== undefined),
    };
  };
  return Object.fromEntries(HARNESS_KINDS.map((kind) => [kind, slot(kind)])) as AccountsFile;
}

function save(home: string, file: AccountsFile): void {
  writeJson(accountsPath(home), file);
}

function find(slot: Slot, id: string): Account {
  const account = slot.accounts.find((row) => row.id === id);
  if (!account) throw new Error(`The account "${id}" is gone. Choose another one.`);
  return account;
}

function checkedKey(kind: HarnessKind, raw: string | undefined, vendor?: OpencodeVendor): string {
  const key = String(raw ?? "").trim();
  if (key.length < 8 || /\s/.test(key)) throw new Error("This is not an API key.");
  // Anthropic lets nobody but its own programs hold these
  if ((kind === "claude" || vendor === "anthropic") && key.startsWith("sk-ant-oat")) {
    throw new Error("This is a sign-in token, not an API key. Add an account that signs in instead.");
  }
  return key;
}

/** What the page may know: names, and the ends of the keys. */
export function listAccounts(home: string) {
  const file = load(home, true);
  const view = ({ key, ...account }: Account) => ({ ...account, ...(key ? { key: maskKey(key) } : {}) });
  const computer = { id: THIS_COMPUTER, name: "This computer", kind: "login" as const };
  return Object.fromEntries(
    HARNESS_KINDS.map((kind) => [
      kind,
      { defaultId: file[kind].defaultId, accounts: [computer, ...file[kind].accounts.map(view)] },
    ]),
  ) as Record<HarnessKind, { defaultId: string; accounts: (Omit<Account, "key"> & { key?: string })[] }>;
}

export function addAccount(home: string, kind: HarnessKind, input: NewAccount): string {
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("Give the account a name.");
  const file = load(home);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "account";
  const taken = new Set([THIS_COMPUTER, ...file[kind].accounts.map((row) => row.id)]);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  const account: Account = { id, name, kind: input.kind };
  if (input.kind === "key") {
    if (kind === "opencode") account.vendor = asVendor(input.vendor);
    account.key = checkedKey(kind, input.key, account.vendor);
  }
  file[kind].accounts.push(account);
  save(home, file);
  return id;
}

export function replaceKey(home: string, kind: HarnessKind, id: string, key: string): void {
  const file = load(home);
  const account = find(file[kind], id);
  if (account.kind !== "key") throw new Error("This account signs in. It has no key.");
  account.key = checkedKey(kind, key, account.vendor);
  save(home, file);
}

export function setDefaultAccount(home: string, kind: HarnessKind, id: string): void {
  const file = load(home);
  if (id !== THIS_COMPUTER) find(file[kind], id);
  file[kind].defaultId = id;
  save(home, file);
}

export function removeAccount(home: string, kind: HarnessKind, id: string): void {
  const file = load(home);
  find(file[kind], id);
  if (file[kind].defaultId === id) throw new Error("This is the default account. Make another one the default first.");
  file[kind].accounts = file[kind].accounts.filter((row) => row.id !== id);
  save(home, file);
  rmSync(folderOf(home, kind, id), { recursive: true, force: true });
}

/** The account a turn works with. `undefined` is the login of this computer. */
export function pickAccount(home: string, kind: HarnessKind, chosen?: string | null): PickedAccount | undefined {
  const slot = load(home)[kind];
  const id = chosen || slot.defaultId;
  if (id === THIS_COMPUTER) return undefined;
  const { name, key, vendor } = find(slot, id);
  const dir = folderOf(home, kind, id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return { name, dir, key, vendor };
}

/** Every API key in here, so that Crew can find one in the output of a tool. */
export function accountKeys(home: string): string[] {
  const file = load(home, true);
  return HARNESS_KINDS.flatMap((kind) => file[kind].accounts.flatMap(({ key }) => key ?? []));
}

/** OpenCode and Codex can work with the same variable as Crew. Every other program goes without it (ADR-0080). */
export function cliEnv(kind: HarnessKind, { OPENROUTER_API_KEY }: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const canUseIt = kind === "opencode" || kind === "codex";
  return OPENROUTER_API_KEY && canUseIt ? { ...process.env, OPENROUTER_API_KEY } : process.env;
}

/** Environments in which OpenCode lists its models, one per account. */
export function opencodeEnvs(home: string, env: NodeJS.ProcessEnv): Record<string, string>[] {
  return listAccounts(home).opencode.accounts.map(({ id }) =>
    withEnv(cliEnv("opencode", env), accountEnv("opencode", pickAccount(home, "opencode", id))),
  );
}

export type SignInState = { signedIn: boolean | null; plan?: string };

/** Asks the CLI, or looks if its sign-in file is there. Never reads that file. */
export async function signInState(
  home: string,
  kind: HarnessKind,
  bin: string | null,
  account: PickedAccount | undefined,
): Promise<SignInState> {
  if (!bin || account?.key) return { signedIn: null };
  const env = withEnv(process.env, accountEnv(kind, account));
  if (kind === "claude") {
    try {
      const { out } = await runCli(bin, ["auth", "status"], { env });
      const status = JSON.parse(out) as { loggedIn?: unknown; subscriptionType?: unknown };
      const plan = String(status.subscriptionType ?? "");
      return { signedIn: status.loggedIn === true, ...(/^[a-z]{2,20}$/.test(plan) ? { plan } : {}) };
    } catch {
      return { signedIn: null }; // an older version without `auth status`
    }
  }
  if (kind === "codex") return { signedIn: (await runCli(bin, ["login", "status"], { env })).code === 0 };
  const file =
    kind === "grok"
      ? join(env.GROK_HOME || join(home, ".grok"), "auth.json")
      : join(env.XDG_DATA_HOME || join(home, ".local", "share"), "opencode", "auth.json");
  // signed out, OpenCode leaves "{}"
  return { signedIn: existsSync(file) && statSync(file).size > 4 };
}

/** The same sign-in as a line for a terminal. */
export function signInCommand(
  kind: HarnessKind,
  bin: string,
  account: PickedAccount | undefined,
  platform: NodeJS.Platform = process.platform,
): string {
  const login = signInArgv(kind).join(" ");
  if (!account && !/\s/.test(bin)) return `${bin} ${login}`;
  if (platform === "win32") {
    const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;
    return `${account ? `$env:${homeVar(kind)}=${quoted(account.dir)}; ` : ""}& ${quoted(bin)} ${login}`;
  }
  const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
  const home = account ? `${homeVar(kind)}=${quoted(account.dir)} ` : "";
  return `${home}${/\s/.test(bin) ? quoted(bin) : bin} ${login}`;
}

/** Opens a terminal with the CLI's own sign-in. Only Windows has one way to do that; elsewhere people copy the command. */
export function openSignIn(kind: HarnessKind, bin: string, account: PickedAccount | undefined): boolean {
  if (process.platform !== "win32") return false;
  // `start` takes its first quoted word as the window title, and Bun quotes a word that has a space
  Bun.spawn(["cmd.exe", "/c", "start", "Crew sign-in", bin, ...signInArgv(kind)], {
    env: withEnv(process.env, accountEnv(kind, account)),
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  return true;
}
