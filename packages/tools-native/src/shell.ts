import { spawn } from "node:child_process";

export type ShellResult = {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

/** A program that prints forever must not grow the office's memory. */
const MAX_CAPTURE = 1024 * 1024;

/** `shell: true` means the pid is the shell; the program is its child. Kill both. */
function killTree(pid: number): void {
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    /* already gone */
  }
}

/** Runs without blocking: the server keeps streaming and other bots keep working. */
export function runShell(command: string, opts: { cwd: string; timeoutMs: number }): Promise<ShellResult> {
  return collect(command, [], { ...opts, shell: true });
}

/** The same for a program, without a shell in between. */
export function runProgram(
  file: string,
  args: string[],
  opts: { cwd: string; timeoutMs: number; env?: NodeJS.ProcessEnv },
): Promise<ShellResult> {
  return collect(file, args, opts);
}

function collect(
  file: string,
  args: string[],
  opts: { cwd: string; timeoutMs: number; env?: NodeJS.ProcessEnv; shell?: boolean },
): Promise<ShellResult> {
  return new Promise((done) => {
    const child = spawn(file, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      shell: opts.shell ?? false,
      windowsHide: true,
      // its own process group on POSIX, so killTree reaches the grandchildren
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const settle = (code: number, timedOut = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done({ code, stdout, stderr, timedOut });
    };
    const timer = setTimeout(() => {
      if (child.pid !== undefined) killTree(child.pid);
      settle(1, true);
    }, opts.timeoutMs);

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (stdout.length < MAX_CAPTURE) stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      if (stderr.length < MAX_CAPTURE) stderr += chunk;
    });
    child.on("error", (err) => {
      stderr += err.message;
      settle(1);
    });
    child.on("close", (code) => settle(code ?? 1));
  });
}
