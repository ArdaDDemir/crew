import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { shortPath } from "./permissions";

export type AlwaysRule = { tool: string; key: string };

/** Tools where one argument says what is allowed. Any other tool is remembered by its whole call. */
const KEY_ARG: Record<string, string> = { apply_patch: "path", shell: "command" };

/** The same call gives the same text, whatever order the model wrote the arguments in. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k, sorted(v)]),
  );
}

export function alwaysPath(crewRoot: string): string {
  return join(crewRoot, "permissions.json");
}

export function fingerprint(tool: string, args: Record<string, unknown>): string {
  const key = KEY_ARG[tool];
  // the same command with the network, or outside the sandbox, is another question
  const more = { ...(args.network === true && { network: true }), ...(args.outside === true && { outside: true }) };
  return `${tool}:${JSON.stringify(sorted(key ? { [key]: args[key], ...more } : args))}`;
}

/** Up to 0.18 a path was kept as it was typed. Now it is named from the project on, as in the question. */
function withShortPath(project: string, rule: AlwaysRule): AlwaysRule {
  if (rule.tool !== "apply_patch") return rule;
  try {
    const { path } = JSON.parse(rule.key.slice("apply_patch:".length)) as { path: string };
    return { ...rule, key: fingerprint(rule.tool, { path: shortPath(project, resolve(project, path)) }) };
  } catch {
    return rule;
  }
}

export function loadAlways(crewRoot: string): AlwaysRule[] {
  const path = alwaysPath(crewRoot);
  if (!existsSync(path)) return [];
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as { rules?: AlwaysRule[] };
    return raw
      .rules!.filter((rule) => typeof rule?.tool === "string" && typeof rule.key === "string")
      .map((rule) => withShortPath(dirname(resolve(crewRoot)), rule));
  } catch {
    return [];
  }
}

export function saveAlways(crewRoot: string, rules: AlwaysRule[]): void {
  const path = alwaysPath(crewRoot);
  mkdirSync(crewRoot, { recursive: true });
  // a project can bring a link to another file of yours
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(path);
  writeFileSync(path, `${JSON.stringify({ rules }, null, 2)}\n`);
}

export function matchesAlways(
  rules: AlwaysRule[],
  tool: string,
  args: Record<string, unknown>,
): boolean {
  const key = fingerprint(tool, args);
  return rules.some((r) => r.tool === tool && r.key === key);
}

export function rememberAlways(
  crewRoot: string,
  tool: string,
  args: Record<string, unknown>,
): AlwaysRule[] {
  const rules = loadAlways(crewRoot);
  const key = fingerprint(tool, args);
  if (!rules.some((r) => r.tool === tool && r.key === key)) {
    rules.push({ tool, key });
    saveAlways(crewRoot, rules);
  }
  return rules;
}

export function removeAlwaysRule(crewRoot: string, tool: string, key: string): AlwaysRule[] {
  const rules = loadAlways(crewRoot).filter((r) => !(r.tool === tool && r.key === key));
  saveAlways(crewRoot, rules);
  return rules;
}
