import type { HarnessKind } from "./argv";

/** OpenCode talks to many vendors. Each reads its key from its own variable. */
export const OPENCODE_VENDORS = {
  opencode: { label: "OpenCode Zen", env: "OPENCODE_API_KEY" },
  anthropic: { label: "Anthropic", env: "ANTHROPIC_API_KEY" },
  openai: { label: "OpenAI", env: "OPENAI_API_KEY" },
  openrouter: { label: "OpenRouter", env: "OPENROUTER_API_KEY" },
  google: { label: "Google", env: "GEMINI_API_KEY" },
} as const;
export type OpencodeVendor = keyof typeof OPENCODE_VENDORS;

export type HarnessAccount = {
  /** The CLI keeps its sign-in, settings, and history here. Crew never reads them. */
  dir: string;
  key?: string;
  vendor?: OpencodeVendor;
};

/** Changes to the environment. `undefined` takes a variable away. */
export type EnvPatch = Record<string, string | undefined>;

const HOME_VAR: Record<HarnessKind, string> = {
  claude: "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
  grok: "GROK_HOME",
  opencode: "XDG_DATA_HOME",
};

/** Anything here would win over the sign-in of an account, so the wrong one would pay. */
const CREDENTIAL_VARS: Record<HarnessKind, string[]> = {
  claude: [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
  ],
  codex: ["CODEX_API_KEY", "OPENAI_API_KEY"],
  grok: ["XAI_API_KEY"],
  opencode: ["OPENCODE_AUTH_CONTENT", ...Object.values(OPENCODE_VENDORS).map((vendor) => vendor.env)],
};

function keyVar(kind: HarnessKind, vendor: OpencodeVendor = "opencode"): string {
  return kind === "opencode" ? OPENCODE_VENDORS[vendor].env : CREDENTIAL_VARS[kind][0]!;
}

/** What to change so that the CLI works as this account. Without one it uses the login of the computer. */
export function accountEnv(kind: HarnessKind, account: HarnessAccount | undefined): EnvPatch {
  if (!account) return {};
  const patch: EnvPatch = Object.fromEntries(CREDENTIAL_VARS[kind].map((name) => [name, undefined]));
  patch[HOME_VAR[kind]] = account.dir;
  if (account.key) {
    patch[keyVar(kind, account.vendor)] = account.key;
    if (kind === "claude") patch.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB = "1";
  }
  return patch;
}

export function withEnv(env: NodeJS.ProcessEnv, patch: EnvPatch): Record<string, string> {
  const merged = Object.entries({ ...env, ...patch });
  return Object.fromEntries(merged.filter((pair): pair is [string, string] => pair[1] !== undefined));
}

/** The vendor's own sign-in. Crew must not see what happens in it (ADR-0073). */
export function signInArgv(kind: HarnessKind): string[] {
  return kind === "claude" || kind === "opencode" ? ["auth", "login"] : ["login"];
}

/** The folder variable alone, for a command that a person copies into a terminal. */
export function homeVar(kind: HarnessKind): string {
  return HOME_VAR[kind];
}
