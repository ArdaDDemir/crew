import { expect, test } from "bun:test";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { UpdateCheck } from "./update.ts";
import { installUpdate, UPDATE_PUBLIC_KEY, verifySignature } from "./update-install.ts";

const b64 = (data: string | Buffer) => Buffer.from(data).toString("base64");

/** Signs the way `tauri signer` does: minisign text, wrapped in base64. */
function signer() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const keyId = randomBytes(8);
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  return {
    publicKey: b64(`untrusted comment: test key\n${b64(Buffer.concat([Buffer.from("Ed"), keyId, raw]))}\n`),
    sign(file: Uint8Array, name: string): string {
      const sig = sign(null, createHash("blake2b512").update(file).digest(), privateKey);
      const comment = `timestamp:1\tfile:${name}`;
      const seal = sign(null, Buffer.concat([sig, Buffer.from(comment)]), privateKey);
      const line = b64(Buffer.concat([Buffer.from("ED"), keyId, sig]));
      return b64(`untrusted comment: test\n${line}\ntrusted comment: ${comment}\n${b64(seal)}\n`);
    },
  };
}

const NAME = "Crew_9.0.0_x64-setup.exe";
const URL_ = `https://example.com/${NAME}`;
const file = new TextEncoder().encode("the real installer");

function setup(over: { served?: Uint8Array; signature?: string; signatureUrl?: string; url?: string } = {}) {
  const key = signer();
  const launched: string[] = [];
  const found: UpdateCheck = {
    status: "available",
    version: "9.0.0",
    notes: "",
    url: over.url ?? URL_,
    signature: "signature" in over ? over.signature : key.sign(file, NAME),
    signatureUrl: over.signatureUrl,
  };
  const run = () =>
    installUpdate(found, {
      publicKey: key.publicKey,
      fetchImpl: async (url) =>
        new Response(url.endsWith(".sig") ? key.sign(file, NAME) : ((over.served ?? file) as BodyInit)),
      launch: (path) => launched.push(path),
    });
  return { key, launched, run };
}

test("a signed installer is launched", async () => {
  const { launched, run } = setup();
  const res = await run();
  expect(launched).toEqual([res.path]);
  expect(readFileSync(res.path, "utf8")).toBe("the real installer");
});

test("a GitHub release keeps the signature in its own file", async () => {
  const { launched, run } = setup({ signature: undefined, signatureUrl: `${URL_}.sig` });
  await run();
  expect(launched.length).toBe(1);
});

test("a changed installer never runs", async () => {
  const { launched, run } = setup({ served: new TextEncoder().encode("something else") });
  await expect(run()).rejects.toThrow("signature does not match");
  expect(launched).toEqual([]);
});

test("an installer signed by someone else never runs", async () => {
  const { launched, run } = setup({ signature: signer().sign(file, NAME) });
  await expect(run()).rejects.toThrow("signature does not match");
  expect(launched).toEqual([]);
});

test("an unsigned update never runs", async () => {
  const { launched, run } = setup({ signature: undefined });
  await expect(run()).rejects.toThrow("not signed");
  expect(launched).toEqual([]);
});

test("an old signed installer cannot pose as a new version", async () => {
  const key = signer();
  const signature = key.sign(file, "Crew_0.1.0_x64-setup.exe");
  expect(() => verifySignature(file, signature, "9.0.0", key.publicKey)).toThrow("another version");
});

test("only a setup.exe over https is installed", async () => {
  await expect(setup({ url: "https://example.com/Crew.zip" }).run()).rejects.toThrow("setup.exe");
  await expect(setup({ url: `http://example.com/${NAME}` }).run()).rejects.toThrow("https");
});

test("with no newer version there is nothing to install", async () => {
  await expect(installUpdate({ status: "current", version: "1.0.0" })).rejects.toThrow("no update");
});

test("the office and Crew.exe trust the same key", () => {
  const conf = join(import.meta.dir, "../../desktop/src-tauri/tauri.conf.json");
  expect(existsSync(conf)).toBe(true);
  expect(JSON.parse(readFileSync(conf, "utf8")).plugins.updater.pubkey).toBe(UPDATE_PUBLIC_KEY);
});
