import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** A new one at each start. It is in memory and in the link that the office prints, nowhere else (ADR-0077). */
export function newOfficeKey(): string {
  return randomBytes(32).toString("base64url");
}

/** The key comes after the #. A browser keeps that part to itself, so no request and no log has it. */
export function officeLink(url: string, key: string): string {
  return `${url}/#key=${key}`;
}

/** Takes the same time wherever the two differ. */
export function isKey(given: string, key: string): boolean {
  const hash = (text: string) => createHash("sha256").update(text, "utf8").digest();
  return timingSafeEqual(hash(given), hash(key));
}

/** `fetch` as the owner, for tests and scripts. */
export function ownerFetch(key: string) {
  return (url: string | URL, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${key}`);
    return fetch(url, { ...init, headers });
  };
}
