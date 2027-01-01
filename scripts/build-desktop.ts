import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import {
  changelogNotesForVersion,
  writeReleaseManifest,
  writeUpdaterManifest,
} from "../apps/web/src/update";
import { CREW_VERSION } from "../apps/web/src/version";
import { ENGINE_FLAGS } from "./engine-flags";

const root = join(import.meta.dir, "..");
const tauriDir = join(root, "apps", "desktop", "src-tauri");
const releaseDir = join(tauriDir, "target", "release");
const publicSrc = join(root, "apps", "web", "public");
const bun = process.execPath;
// Outside releaseDir: tauri copies bundle resources there, and a file cannot be copied onto itself.
const sidecar = join(tauriDir, "target", "sidecar", "crew-server.exe");

function run(cmd: string[], cwd: string, env?: Record<string, string>) {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
    ...(env ? { env: { ...process.env, ...env } } : {}),
  });
  if (proc.exitCode !== 0) {
    throw new Error(`${cmd.join(" ")} exited ${proc.exitCode}`);
  }
}

mkdirSync(releaseDir, { recursive: true });
mkdirSync(join(sidecar, ".."), { recursive: true });
console.log("compile crew-server.exe");
run([bun, "build", ...ENGINE_FLAGS, join(root, "apps", "web", "src", "server.ts"), "--outfile", sidecar], root);
// Of the lock file. Nothing may be downloaded here, because the last step has the key that signs updates.
const tauriExe = join(root, "apps", "desktop", "node_modules", ".bin", "tauri.exe");
if (!existsSync(tauriExe)) throw new Error("the Tauri tool is missing. Run bun install first");
/** With the engine and the office pages. Only here, so a debug build does not need a compiled engine. */
const tauri = (...args: string[]) => [tauriExe, ...args, "--config", "tauri.bundle.json"];

console.log("tauri build");
// Foreign packages run code in this step, so they must not see the key (ADR-0084).
run([...tauri("build", "--no-bundle"), "--", "--locked"], tauriDir);

console.log("tauri bundle");
const signingKey = join(homedir(), ".tauri", "crew-updater.key");
const signingPw = join(homedir(), ".tauri", "crew-updater.pw");
const signEnv = existsSync(signingKey)
  ? {
      TAURI_SIGNING_PRIVATE_KEY: readFileSync(signingKey, "utf8"),
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: existsSync(signingPw) ? readFileSync(signingPw, "utf8").trim() : "",
    }
  : undefined;
if (!signEnv) console.log("no key to sign updates with: these installers cannot be served as an update");
/** The installers of this version in a folder, which keeps those of older versions too. */
const made = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith(`Crew_${CREW_VERSION}_`)) : []);
const nsisDir = join(releaseDir, "bundle", "nsis");
const msiDir = join(releaseDir, "bundle", "msi");
const nsisOut = join(root, "dist", "crew-windows-nsis");
const msiOut = join(root, "dist", "crew-windows-msi");
// If an installer fails, one from an earlier build of this version must not pass for it.
for (const dir of [nsisDir, msiDir, nsisOut, msiOut]) for (const name of made(dir)) rmSync(join(dir, name));
// The bundler marks Crew.exe with each kind, and the portable folder gets the last mark: nsis, as the updates are.
for (const kind of ["msi", "nsis"]) {
  try {
    run([...tauri("bundle", "--bundles", kind), ...(signEnv ? [] : ["--no-sign"])], tauriDir, signEnv);
  } catch {
    console.log(`the ${kind} installer failed`);
  }
}

const built = ["Crew.exe", "crew-desktop.exe"]
  .map((name) => join(releaseDir, name))
  .find((p) => existsSync(p));
if (!built) throw new Error("Crew.exe missing after tauri build");

const dist = join(root, "dist", "crew-windows");
mkdirSync(dist, { recursive: true });
cpSync(built, join(dist, "Crew.exe"));
if (existsSync(sidecar)) cpSync(sidecar, join(dist, "crew-server.exe"));
rmSync(join(dist, "public"), { recursive: true, force: true }); // no pages left over from an older build
cpSync(publicSrc, join(dist, "public"), { recursive: true });
console.log(`portable folder  ${dist}`);
if (made(nsisDir).length) {
  cpSync(nsisDir, nsisOut, { recursive: true });
  console.log(`NSIS installer  ${nsisOut}`);
}
if (made(msiDir).length) {
  cpSync(msiDir, msiOut, { recursive: true });
  console.log(`MSI installer   ${msiOut}`);
}

/** Every installer up to 0.12.9 shipped without the engine. Unpack the MSI (no install) and look. */
function assertInstallerIsComplete(msi: string) {
  const unpacked = mkdtempSync(join(tmpdir(), "crew-msi-"));
  try {
    run(["msiexec", "/a", msi, "/qn", `TARGETDIR=${unpacked}`], root);
    const files = readdirSync(unpacked, { recursive: true }).map((f) => String(f).replaceAll("\\", "/"));
    const pages = readdirSync(publicSrc, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => `public/${relative(publicSrc, join(f.parentPath, f.name)).replaceAll("\\", "/")}`);
    for (const need of ["Crew.exe", "crew-server.exe", ...pages]) {
      if (!files.some((f) => f.endsWith(`/${need}`))) throw new Error(`installer is missing ${need}`);
    }
  } finally {
    rmSync(unpacked, { recursive: true, force: true });
  }
}

const nsisName = made(nsisOut).find((name) => name.endsWith(".exe"));
const msiName = made(msiOut).find((name) => name.endsWith(".msi"));
if (msiName) {
  assertInstallerIsComplete(join(msiOut, msiName));
  console.log("installer has the engine and the office pages");
}
const changelog = existsSync(join(root, "CHANGELOG.md"))
  ? readFileSync(join(root, "CHANGELOG.md"), "utf8")
  : "";
const notes = changelogNotesForVersion(changelog, CREW_VERSION);
const sigName = nsisName ? `${nsisName}.sig` : undefined;
const sigPath = sigName ? join(nsisOut, sigName) : undefined;
if (sigPath && existsSync(sigPath)) {
  const signature = readFileSync(sigPath, "utf8");
  const latest = writeUpdaterManifest(join(root, "dist"), {
    version: CREW_VERSION,
    notes,
    signature,
    repo: "ArdaDDemir/crew",
  });
  console.log(`latest.json     ${latest} (tauri updater, signed)`);
  const sigOut = join(root, "dist", sigName!);
  writeFileSync(sigOut, signature, "utf8");
  console.log(`updater sig     ${sigOut}`);
} else {
  const latest = writeReleaseManifest(join(root, "dist"), {
    version: CREW_VERSION,
    notes,
    msi: msiName,
    nsis: nsisName,
    baseUrl: process.env.CREW_RELEASE_BASE,
  });
  console.log(`latest.json     ${latest} (unsigned fallback)`);
}
