import type { BotProviderBind, ChatEvent, Provider } from "@crew/core";
import {
  DEFAULT_HARNESS_MODEL,
  HARNESS_KINDS,
  HarnessCliProvider,
  shouldSpawnHarness,
  type CrewPermissionMode,
  type HarnessKind,
  type HarnessRunner,
} from "@crew/provider-harness";
import { cliEnv, pickAccount } from "./accounts";
import { harnessMcpServers, loadMcp } from "./mcp";
import { NOT_AGREED, waiting } from "./project-trust";
import { loadProviders, whichBinary } from "./providers";
import { hidingProvider, secretsAt } from "./secrets";

/** A turn that ends with this error. The reason belongs in the room, where the person was called. */
export function failing(message: string): Provider {
  return {
    async *complete(): AsyncIterable<ChatEvent> {
      yield { type: "error", message };
      yield { type: "done" };
    },
  };
}

/**
 * The CLI that does a person's turns, or undefined when OpenRouter does them.
 * Nobody starts a turn while a setting of the project waits for the owner: files change while people work.
 */
export function bindHarness(input: {
  cwd: string;
  home: string;
  harness?: string | null;
  harnessModel?: string | null;
  /** Nothing means the default account of this CLI. */
  account?: string | null;
  mode: CrewPermissionMode;
  /** With Crew's own keys. */
  env: NodeJS.ProcessEnv;
  run?: HarnessRunner;
  signal?: AbortSignal;
}): BotProviderBind | undefined {
  const { cwd, home, mode } = input;
  if (waiting({ cwd, home }).length) return { provider: failing(NOT_AGREED), fallbackModel: undefined };
  const kind = HARNESS_KINDS.find((id) => id === input.harness) as HarnessKind | undefined;
  if (!kind || !shouldSpawnHarness(mode)) return undefined;
  const slot = loadProviders(cwd)[kind];
  if (!slot.enabled) return undefined;
  const model = input.harnessModel?.trim() || DEFAULT_HARNESS_MODEL[kind];
  let account;
  try {
    account = pickAccount(home, kind, input.account);
  } catch (err) {
    return { provider: failing((err as Error).message), model, fallbackModel: undefined };
  }
  const provider = new HarnessCliProvider({
    kind,
    binary: slot.binary?.trim() || whichBinary(kind) || kind,
    cwd,
    account,
    mode,
    run: input.run,
    signal: input.signal,
    env: cliEnv(kind, input.env),
    mcpServers: harnessMcpServers(loadMcp(cwd)),
  });
  return { provider: hidingProvider(provider, secretsAt(input)), model, fallbackModel: undefined };
}
