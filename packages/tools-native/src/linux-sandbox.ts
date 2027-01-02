/** The sandbox on Linux: bubblewrap shows a command its own view of the disk and the network (ADR-0087). */
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { cachesIn, checkRoot, closedIn, idOf, keptIn, type Sandbox } from "./sandbox-rules";
import { runProgram } from "./shell";

/** Nobody needs them to work on a project, and they open other computers. */
const KEYS = [".crew", ".ssh", ".aws", ".azure", ".gnupg", ".kube", ".netrc", ".git-credentials", ".pgpass"];

/** A system can forbid this to programs without rights, so only a try says whether it works. */
function findBwrap(): string | undefined {
  const bwrap = Bun.which("bwrap");
  if (!bwrap) return undefined;
  const tried = spawnSync(bwrap, ["--unshare-pid", "--unshare-net", "--ro-bind", "/", "/", "--proc", "/proc", "true"], {
    env: process.env,
    timeout: 5000,
  });
  return tried.status === 0 ? bwrap : undefined;
}

/** How programs say that they got no connection. Servers of this computer are out of reach too. */
const OFFLINE = /could not resolve|DNSResolveFailed|name resolution|ENOTFOUND|EAI_AGAIN|ETIMEOUT|ENETUNREACH|unreachable|ECONNREFUSED|connection ?refused|n[o']t connect/i;

const isFolder = (path: string) => statSync(path).isDirectory();
const isLink = (path: string) => lstatSync(path).isSymbolicLink();
const hide = (path: string) => (isFolder(path) ? ["--tmpfs", path] : ["--ro-bind", "/dev/null", path]);

function view(root: string, home: string, temp: string, network: boolean): string[] {
  const names = realpathSync("/etc/resolv.conf");
  const kept = keptIn(root).filter((name) => !isLink(join(root, name)));
  // a mount cannot be moved away, but the folder around it can, unless it is a mount too
  const around = new Set(kept.map(dirname).filter((name) => name !== "." && !isLink(join(root, name))));
  return [
    ...["--die-with-parent", "--new-session", "--unshare-pid", "--unshare-ipc", "--unshare-uts"],
    ...(network ? [] : ["--unshare-net"]),
    ...["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"],
    // the sockets there lead to programs outside: Docker, the desktop, and Windows under WSL
    ...["--tmpfs", "/run"],
    ...(network && names.startsWith("/run/") ? ["--ro-bind", names, names] : []),
    ...KEYS.map((name) => join(home, name)).filter((path) => existsSync(path)).flatMap((path) => hide(realpathSync(path))),
    ...["--bind", temp, "/tmp"],
    ...["--bind", root, root],
    ...[...around].flatMap((name) => ["--bind", join(root, name), join(root, name)]),
    ...kept.flatMap((name) => ["--ro-bind", join(root, name), join(root, name)]),
    ...closedIn(root).flatMap((name) => hide(join(root, name))),
    ...["--chdir", root],
  ];
}

export function linuxSandbox({ home }: { home: string }): Sandbox | undefined {
  const bwrap = process.platform === "linux" ? findBwrap() : undefined;
  if (!bwrap) return undefined;
  return {
    note: "Keys in the home folder, such as .ssh, cannot be read.",
    async run(command, { cwd, timeoutMs, network = false }) {
      const root = realpathSync(resolve(cwd));
      checkRoot(root, realpathSync(home));
      const temp = join(home, ".cache", "crew", idOf(root));
      mkdirSync(temp, { recursive: true });
      const env = { ...process.env, ...cachesIn("/tmp"), TMPDIR: "/tmp", XDG_CACHE_HOME: "/tmp/cache" };
      const args = [...view(root, home, temp, network), "/bin/sh", "-c", command];
      const result = await runProgram(bwrap, args, { cwd: root, timeoutMs, env });
      return { ...result, wantedNetwork: !network && OFFLINE.test(result.stdout + result.stderr) };
    },
  };
}
