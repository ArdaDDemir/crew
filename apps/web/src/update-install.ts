import { createHash, createPublicKey, verify } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asUpdateUrl, type FetchFn, type UpdateCheck } from "./update.ts";

/** The public half of the release key. Crew.exe has the same one in tauri.conf.json. */
export const UPDATE_PUBLIC_KEY =
  "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEFDNzNCQTBGODFGMEVBNzcKUldSMzZ2Q0JEN3B6ckUxUHVFN0I2ajJDQ1Vrd3o3UmpIOE9SL0dKbXYycVBwT2hPVmpFTnM1NVQK";

/** DER header of an Ed25519 public key; the 32 raw bytes follow it. */
const ED25519_DER = Buffer.from("302a300506032b6570032100", "hex");

const unwrap = (wrapped: string) => Buffer.from(wrapped, "base64").toString("utf8").split("\n");

/**
 * Checks a minisign signature as Tauri writes it: two bytes of algorithm, eight
 * of key id, then the signature. A second signature covers the comment, which
 * names the file, so an old release cannot be served as a new one.
 */
export function verifySignature(
  file: Uint8Array,
  signature: string,
  version: string,
  publicKey: string = UPDATE_PUBLIC_KEY,
): void {
  const key = Buffer.from(unwrap(publicKey)[1] ?? "", "base64");
  const [, line = "", commentLine = "", seal = ""] = unwrap(signature);
  const sig = Buffer.from(line, "base64");
  const comment = commentLine.replace(/^trusted comment: /, "").trimEnd();

  const matches = () => {
    if (key.length !== 42 || sig.length !== 74) return false;
    if (sig.toString("latin1", 0, 2) !== "ED") return false;
    if (!sig.subarray(2, 10).equals(key.subarray(2, 10))) return false;
    const ed25519 = createPublicKey({
      key: Buffer.concat([ED25519_DER, key.subarray(10)]),
      format: "der",
      type: "spki",
    });
    const raw = sig.subarray(10);
    const digest = createHash("blake2b512").update(file).digest();
    return (
      verify(null, digest, ed25519, raw) &&
      verify(null, Buffer.concat([raw, Buffer.from(comment)]), ed25519, Buffer.from(seal, "base64"))
    );
  };
  if (!matches()) throw new Error("the update's signature does not match. Nothing was installed");

  const signedName = comment.split("\tfile:")[1] ?? "";
  if (!signedName.includes(`_${version}_`)) {
    throw new Error("the update is signed for another version. Nothing was installed");
  }
}

function launchInstaller(file: string): void {
  if (process.platform !== "win32") throw new Error("the installer runs on Windows only");
  Bun.spawn([file], { env: process.env, stdin: "ignore", stdout: "ignore", stderr: "ignore" }).unref();
}

/** Downloads the update that the office itself found, and runs it only if we signed it. */
export async function installUpdate(
  found: UpdateCheck,
  deps: { fetchImpl?: FetchFn; launch?: (file: string) => void; publicKey?: string } = {},
): Promise<{ ok: true; version: string; path: string }> {
  if (found.status === "error") throw new Error(found.error);
  if (found.status !== "available") throw new Error("there is no update to install");
  const fetchImpl = deps.fetchImpl ?? fetch;
  const download = async (raw: string) => {
    const url = asUpdateUrl(raw);
    if (!url) throw new Error("the update must be served over https");
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    return res;
  };

  if (!/-setup\.exe$/i.test(found.url)) throw new Error("this release has no setup.exe");
  const signature =
    found.signature || (found.signatureUrl ? await (await download(found.signatureUrl)).text() : "");
  if (!signature) throw new Error("this update is not signed. Nothing was installed");

  const file = new Uint8Array(await (await download(found.url)).arrayBuffer());
  verifySignature(file, signature.trim(), found.version, deps.publicKey);

  // A fresh folder: nothing can wait there to replace the file we just checked.
  const path = join(mkdtempSync(join(tmpdir(), "crew-update-")), `Crew_${found.version}_x64-setup.exe`);
  writeFileSync(path, file);
  (deps.launch ?? launchInstaller)(path);
  return { ok: true, version: found.version, path };
}
