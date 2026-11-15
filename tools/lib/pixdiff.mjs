// How different are two pictures, and where?
//
// A gate that compares two shots can hash them, which answers "the same?" and
// nothing else. When the answer is no, the next question is always *how much,
// and in which part of the frame* — `motion_shots`' frozen pair differed in the
// far top-right band, which is the chunk baker still working, and somebody had
// to measure that by hand to find out (A119's round, and again at S24).
//
// The decode happens in a page, as `palette_compare.mjs` does it: the browser
// is the PNG decoder this project already depends on, and a hand-rolled one
// would be a second thing to be wrong.

import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));

/**
 * @param a,b       paths, relative to the repo root or absolute
 * @param tolerance per-channel sum below which a pixel counts as the same; 6 is
 *                  one step of anti-aliasing on the palette this game uses
 * @returns `{ changed, of, share, worst, box, w, h }`, or `{ error }` when the
 *          two pictures are not the same size
 */
export async function pixdiff(a, b, { tolerance = 6 } = {}) {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage();
    const load = async (path) =>
      `data:image/png;base64,${(await readFile(resolve(root, path))).toString("base64")}`;
    return await page.evaluate(async ([srcA, srcB, limit]) => {
      const pixels = async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return {
          data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          w: canvas.width, h: canvas.height,
        };
      };
      const A = await pixels(srcA);
      const B = await pixels(srcB);
      if (A.w !== B.w || A.h !== B.h) return { error: `${A.w}x${A.h} against ${B.w}x${B.h}` };
      let changed = 0;
      let worst = 0;
      let x0 = A.w; let y0 = A.h; let x1 = -1; let y1 = -1;
      for (let i = 0; i < A.data.length; i += 4) {
        const d = Math.abs(A.data[i] - B.data[i])
          + Math.abs(A.data[i + 1] - B.data[i + 1])
          + Math.abs(A.data[i + 2] - B.data[i + 2]);
        if (d <= limit) continue;
        changed += 1;
        if (d > worst) worst = d;
        const p = i / 4;
        const x = p % A.w;
        const y = Math.floor(p / A.w);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      return {
        changed, of: A.w * A.h, share: changed / (A.w * A.h), worst,
        box: x1 < 0 ? undefined : { x0, y0, x1, y1 }, w: A.w, h: A.h,
      };
    }, [await load(a), await load(b), tolerance]);
  } finally {
    await browser.close();
  }
}

/** One line a gate can print beside a failure. */
export function describeDiff(diff) {
  if (diff.error) return diff.error;
  if (diff.changed === 0) return "identical";
  const where = diff.box
    ? `in ${diff.box.x1 - diff.box.x0 + 1}x${diff.box.y1 - diff.box.y0 + 1} px at (${diff.box.x0}, ${diff.box.y0})`
    : "";
  return `${diff.changed} of ${diff.of} px (${(diff.share * 100).toFixed(2)}%), worst ${diff.worst}, ${where}`;
}
