/** bun run scripts/make-icons.ts — draws the icons of Crew.exe from apps/web/public/favicon.svg */
import { join } from "node:path";
import { chromium } from "playwright";

const root = join(import.meta.dir, "..");
const out = join(root, "apps", "desktop", "src-tauri", "icons");
const PNGS = { "32x32.png": 32, "128x128.png": 128, "256x256.png": 256, "icon.png": 1024 };
const ICO_SIZES = [16, 24, 32, 48, 64, 256];

type Picture = { size: number; png: Uint8Array; rgba: Uint8Array };

/** An .ico holds plain bitmaps, bottom row first. Only the 256 one may be a PNG. */
function bitmap({ size, rgba }: Picture): Uint8Array {
  const mask = Math.ceil(size / 32) * 4 * size;
  const data = new Uint8Array(40 + size * size * 4 + mask);
  const head = new DataView(data.buffer);
  head.setUint32(0, 40, true);
  head.setInt32(4, size, true);
  head.setInt32(8, size * 2, true);
  head.setUint16(12, 1, true);
  head.setUint16(14, 32, true);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = 40 + ((size - 1 - y) * size + x) * 4;
      data.set([rgba[from + 2]!, rgba[from + 1]!, rgba[from]!, rgba[from + 3]!], to);
    }
  }
  return data;
}

export function ico(pictures: Picture[]): Uint8Array {
  const images = pictures.map((p) => (p.size === 256 ? p.png : bitmap(p)));
  const head = new DataView(new ArrayBuffer(6 + 16 * images.length));
  head.setUint16(2, 1, true);
  head.setUint16(4, images.length, true);
  let offset = head.byteLength;
  for (const [i, image] of images.entries()) {
    const at = 6 + 16 * i;
    const side = pictures[i]!.size % 256; // 0 means 256
    head.setUint8(at, side);
    head.setUint8(at + 1, side);
    head.setUint16(at + 4, 1, true);
    head.setUint16(at + 6, 32, true);
    head.setUint32(at + 8, image.length, true);
    head.setUint32(at + 12, offset, true);
    offset += image.length;
  }
  return Buffer.concat([new Uint8Array(head.buffer), ...images]);
}

if (import.meta.main) {
  const svg = await Bun.file(join(root, "apps", "web", "public", "favicon.svg")).text();
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  const draw = async (size: number): Promise<Picture> => {
    const { png, rgba } = await page.evaluate(
      async ({ svg, size }) => {
        const image = new Image(size, size);
        image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const g = canvas.getContext("2d")!;
        g.drawImage(image, 0, 0, size, size);
        return { png: canvas.toDataURL("image/png").split(",")[1]!, rgba: [...g.getImageData(0, 0, size, size).data] };
      },
      { svg, size },
    );
    return { size, png: Buffer.from(png, "base64"), rgba: Uint8Array.from(rgba) };
  };
  for (const [name, size] of Object.entries(PNGS)) await Bun.write(join(out, name), (await draw(size)).png);
  const pictures: Picture[] = [];
  for (const size of ICO_SIZES) pictures.push(await draw(size));
  await Bun.write(join(out, "icon.ico"), ico(pictures));
  await browser.close();
  console.log(`wrote ${Object.keys(PNGS).join(", ")} and icon.ico to ${out}`);
}
