import { expect, test } from "bun:test";
import { accountEnv, signInArgv, withEnv } from "./account";
import { HARNESS_KINDS } from "./argv";

test("each CLI looks for its sign-in in the folder of the account", () => {
  const dir = "/home/me/.crew/accounts/x/work";
  expect(accountEnv("claude", { dir }).CLAUDE_CONFIG_DIR).toBe(dir);
  expect(accountEnv("codex", { dir }).CODEX_HOME).toBe(dir);
  expect(accountEnv("grok", { dir }).GROK_HOME).toBe(dir);
  expect(accountEnv("opencode", { dir }).XDG_DATA_HOME).toBe(dir);
});

test("a key goes to the variable its CLI reads", () => {
  const account = { dir: "/a", key: "k" };
  expect(accountEnv("claude", account).ANTHROPIC_API_KEY).toBe("k");
  expect(accountEnv("codex", account).CODEX_API_KEY).toBe("k");
  expect(accountEnv("grok", account).XAI_API_KEY).toBe("k");
  expect(accountEnv("opencode", account).OPENCODE_API_KEY).toBe("k");
  expect(accountEnv("opencode", { ...account, vendor: "openai" }).OPENAI_API_KEY).toBe("k");
});

test("a key that is set on the computer never pays for a signed-in account", () => {
  const computer = {
    PATH: "/bin",
    ANTHROPIC_API_KEY: "computer",
    ANTHROPIC_AUTH_TOKEN: "computer",
    CLAUDE_CODE_OAUTH_TOKEN: "computer",
    CLAUDE_CODE_USE_BEDROCK: "1",
    CODEX_API_KEY: "computer",
    OPENAI_API_KEY: "computer",
    XAI_API_KEY: "computer",
    OPENCODE_API_KEY: "computer",
  };
  const left = (kind: (typeof HARNESS_KINDS)[number]) =>
    Object.keys(withEnv(computer, accountEnv(kind, { dir: "/a" }))).sort();
  expect(left("claude")).not.toContain("ANTHROPIC_API_KEY");
  expect(left("claude")).not.toContain("ANTHROPIC_AUTH_TOKEN");
  expect(left("claude")).not.toContain("CLAUDE_CODE_OAUTH_TOKEN");
  expect(left("claude")).not.toContain("CLAUDE_CODE_USE_BEDROCK");
  expect(left("codex")).not.toContain("CODEX_API_KEY");
  expect(left("codex")).not.toContain("OPENAI_API_KEY");
  expect(left("grok")).not.toContain("XAI_API_KEY");
  expect(left("opencode")).not.toContain("OPENCODE_API_KEY");
  expect(left("opencode")).not.toContain("ANTHROPIC_API_KEY");
  for (const kind of HARNESS_KINDS) expect(left(kind)).toContain("PATH");
});

test("Claude keeps an account's key away from the commands it runs", () => {
  expect(accountEnv("claude", { dir: "/a", key: "k" }).CLAUDE_CODE_SUBPROCESS_ENV_SCRUB).toBe("1");
});

test("the login of this computer changes nothing", () => {
  for (const kind of HARNESS_KINDS) expect(accountEnv(kind, undefined)).toEqual({});
});

test("signing in is always the CLI's own command", () => {
  expect(HARNESS_KINDS.map((kind) => signInArgv(kind).join(" "))).toEqual(["auth login", "login", "login", "auth login"]);
});
