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
run(
  [
    bun,
    "build",
    "--compile",
    "--external",
    "playwright",
    join(root, "apps", "web", "src", "server.ts"),
    "--outfile",
    sidecar,
  ],
  root,
);
console.log("tauri build");
const signingKey = join(homedir(), ".tauri", "crew-updater.key");
const signingPw = join(homedir(), ".tauri", "crew-updater.pw");
let signEnv: Record<string, string> | undefined;
if (existsSync(signingKey)) {
  signEnv = {
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(signingKey, "utf8"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: existsSync(signingPw)
      ? readFileSync(signingPw, "utf8").trim()
      : "",
  };
  console.log("updater signing key loaded");
} else {
  console.log("no updater signing key (updater artifacts will fail)");
}
const tauriExe = join(root, "apps", "desktop", "node_modules", ".bin", "tauri.exe");
const tauriJs = join(root, "apps", "desktop", "node_modules", "@tauri-apps", "cli", "tauri.js");
function tauriCmd(mode: "all" | "none" | "nsis" | "msi") {
  // The engine and the office pages. Only here, so a debug build does not need a compiled engine.
  const flag = ["--config", "tauri.bundle.json"];
  if (mode === "none") flag.push("--no-bundle");
  else if (mode !== "all") flag.push("--bundles", mode);
  if (existsSync(tauriExe)) return [tauriExe, "build", ...flag];
  if (existsSync(tauriJs)) return [bun, tauriJs, "build", ...flag];
  return [bun, "x", "@tauri-apps/cli", "build", ...flag];
}
// tauri resolves --config against the working directory
const desktopDir = tauriDir;
function tryTauri(mode: "all" | "none" | "nsis" | "msi"): boolean {
  try {
    run(tauriCmd(mode), desktopDir, signEnv);
    return true;
  } catch {
    return false;
  }
}
if (!tryTauri("all")) {
  console.log("combined NSIS+MSI bundle failed; trying each installer, then portable");
  const nsisOk = tryTauri("nsis");
  if (!nsisOk) console.log("NSIS bundle failed (install NSIS for the .exe installer)");
  const msiOk = tryTauri("msi");
  if (!msiOk) console.log("MSI bundle failed (install WiX for the .msi)");
  if (!nsisOk && !msiOk && !tryTauri("none")) throw new Error("tauri portable build failed");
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
const nsisDir = join(tauriDir, "target", "release", "bundle", "nsis");
if (existsSync(nsisDir)) {
  const out = join(root, "dist", "crew-windows-nsis");
  mkdirSync(out, { recursive: true });
  cpSync(nsisDir, out, { recursive: true });
  console.log(`NSIS installer  ${out}`);
}
const msiDir = join(tauriDir, "target", "release", "bundle", "msi");
if (existsSync(msiDir)) {
  const out = join(root, "dist", "crew-windows-msi");
  mkdirSync(out, { recursive: true });
  cpSync(msiDir, out, { recursive: true });
  console.log(`MSI installer   ${out}`);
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

function firstFile(dir: string, re: RegExp): string | undefined {
  if (!existsSync(dir)) return undefined;
  const names = readdirSync(dir).filter((name) => re.test(name));
  return names.find((name) => name.includes(CREW_VERSION)) ?? names[0];
}
const nsisName = firstFile(join(root, "dist", "crew-windows-nsis"), /\.exe$/i);
const msiName = firstFile(join(root, "dist", "crew-windows-msi"), /\.msi$/i);
if (msiName) {
  assertInstallerIsComplete(join(root, "dist", "crew-windows-msi", msiName));
  console.log("installer has the engine and the office pages");
}
const changelog = existsSync(join(root, "CHANGELOG.md"))
  ? readFileSync(join(root, "CHANGELOG.md"), "utf8")
  : "";
const notes = changelogNotesForVersion(changelog, CREW_VERSION);
const sigName = nsisName ? `${nsisName}.sig` : undefined;
const sigPath = sigName ? join(root, "dist", "crew-windows-nsis", sigName) : undefined;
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
