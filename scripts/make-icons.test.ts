import { expect, test } from "bun:test";
import { join } from "node:path";
import { ico } from "./make-icons";

const red = (size: number) => {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([255, 0, 0, 255], i);
  return { size, rgba, png: new Uint8Array([137, 80, 78, 71]) };
};

test("an icon file lists its pictures, and each starts where the list says", () => {
  const file = ico([red(16), red(256)]);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  expect([view.getUint16(2, true), view.getUint16(4, true)]).toEqual([1, 2]);
  const first = view.getUint32(6 + 12, true);
  const second = view.getUint32(22 + 12, true);
  expect(first).toBe(6 + 2 * 16);
  expect(view.getUint32(first, true)).toBe(40);
  expect([...file.slice(first + 40, first + 44)]).toEqual([0, 0, 255, 255]); // blue, green, red, alpha
  expect([...file.slice(second)]).toEqual([137, 80, 78, 71]);
  expect(view.getUint8(22)).toBe(0); // how the format writes 256
});

test("Crew.exe has an icon for every size that Windows shows", async () => {
  const file = new DataView(await Bun.file(join(import.meta.dir, "../apps/desktop/src-tauri/icons/icon.ico")).arrayBuffer());
  const sizes = Array.from({ length: file.getUint16(4, true) }, (_, i) => file.getUint8(6 + 16 * i) || 256);
  expect(sizes).toEqual([16, 24, 32, 48, 64, 256]);
});
