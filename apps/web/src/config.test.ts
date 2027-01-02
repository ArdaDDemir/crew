import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeConfig, maskKey, writeConfigFile, userConfigPath } from "./config";

test("env overrides user config; an agreed project overrides the user's", async () => {
  const home = await mkdtemp(join(tmpdir(), "crew-home-"));
  const cwd = await mkdtemp(join(tmpdir(), "crew-cwd-"));
  writeConfigFile(userConfigPath(home), {
    apiKey: "user-key",
    model: "openai/gpt-4o-mini",
  });
  writeConfigFile(join(cwd, ".crew", "config.json"), {
    model: "z-ai/glm-5.2:free",
    baseUrl: "https://models.example/v1",
  });
  const env = { OPENROUTER_API_KEY: "env-key" };
  const merged = mergeConfig({ cwd, home, env, agreed: true });
  expect(merged.apiKey).toBe("env-key");
  expect(merged.model).toBe("z-ai/glm-5.2:free");
  expect(merged.baseUrl).toBe("https://models.example/v1");
  expect(mergeConfig({ cwd, home, env, agreed: false })).toMatchObject({ model: "z-ai/glm-5.2:free", baseUrl: undefined });
});

test("maskKey hides the middle", () => {
  expect(maskKey("sk-or-1234567890abcd")).toBe("sk-o…abcd");
  expect(maskKey(undefined)).toBe("(not set)");
});
