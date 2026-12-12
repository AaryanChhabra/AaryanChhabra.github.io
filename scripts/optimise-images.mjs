// Makes web-ready copies of the original photos in photos-src/.
//
//   photos-src/gallery/*.jpg   ->  public/gallery/photos/<name>-<width>.{avif,webp,jpg}
//   photos-src/forest.jpeg     ->  public/gallery/photos/forest-<width>.{...}
//                                  (the photo on the main page's Photography link)
//   photos-src/DSCF*.jpeg      ->  public/gallery/photos/DSCF*-<width>.{...}
//                                  (the film frames in the footer's Photography strip)
//
// It also writes src/photos.json, which lists each photo's sizes so the HTML
// can use srcset with width/height (no layout shift while images load).
//
// Runs automatically before `npm run dev` and `npm run build`. Files that are
// already newer than their original are skipped, so repeat runs are fast.
// Metadata (EXIF, including any GPS location) is not copied to the outputs.

import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { join, parse, relative } from 'node:path';
import sharp from 'sharp';

const root = join(import.meta.dirname, '..');

const groups = [
  { name: 'gallery', src: 'photos-src/gallery', out: 'public/gallery/photos', widths: [480, 960, 1600, 2400] },
  // `only` limits a group to the listed files in its folder.
  { name: 'photographyLink', src: 'photos-src', only: ['forest.jpeg'], out: 'public/gallery/photos', widths: [480, 960, 1600, 2400] },
  // the film frames in the footer's Photography strip (shown small)
  { name: 'reel', src: 'photos-src', only: ['DSCF4029.JPG', 'DSCF4253.jpeg', 'DSCF4265.jpeg', 'DSCF5020.jpeg', 'DSCF5024.jpeg'], out: 'public/gallery/photos', widths: [480, 960] },
];

const formats = [
  { ext: 'avif', apply: (img) => img.avif({ quality: 50, effort: 4 }) },
  { ext: 'webp', apply: (img) => img.webp({ quality: 75 }) },
  { ext: 'jpg', apply: (img) => img.jpeg({ quality: 78, mozjpeg: true }) },
];

async function isUpToDate(outPath, srcMtime) {
  try {
    return (await stat(outPath)).mtimeMs >= srcMtime;
  } catch {
    return false;
  }
}

const manifest = {};
let made = 0;
let skipped = 0;

for (const group of groups) {
  const srcDir = join(root, group.src);
  const outDir = join(root, group.out);
  await mkdir(outDir, { recursive: true });

  const files = (await readdir(srcDir))
    .filter((f) => /\.(jpe?g|png|tiff?|heic)$/i.test(f))
    .filter((f) => !group.only || group.only.includes(f))
    .sort(
    (a, b) => a.localeCompare(b, undefined, { numeric: true }),
  );

  manifest[group.name] = [];

  for (const file of files) {
    const srcPath = join(srcDir, file);
    const { name } = parse(file);
    const srcMtime = (await stat(srcPath)).mtimeMs;

    // .rotate() with no argument applies the camera's orientation flag,
    // so the reported size is the size as the photo is actually viewed.
    const meta = await sharp(srcPath).rotate().metadata();
    const upright = meta.orientation >= 5 ? { w: meta.height, h: meta.width } : { w: meta.width, h: meta.height };

    // Never upscale: keep only target widths smaller than the original,
    // and if the original is no wider than the largest target, add its own width.
    const widths = group.widths.filter((w) => w < upright.w);
    if (upright.w <= group.widths.at(-1)) widths.push(upright.w);

    const sizes = widths.map((w) => ({ width: w, height: Math.round((upright.h * w) / upright.w) }));

    for (const { width } of sizes) {
      for (const format of formats) {
        const outPath = join(outDir, `${name}-${width}.${format.ext}`);
        if (await isUpToDate(outPath, srcMtime)) {
          skipped++;
          continue;
        }
        const img = sharp(srcPath).rotate().resize({ width, withoutEnlargement: true });
        await format.apply(img).toFile(outPath);
        made++;
        console.log(`  made ${relative(root, outPath)}`);
      }
    }

    manifest[group.name].push({
      name,
      path: `/${relative(join(root, 'public'), outDir)}/`,
      width: upright.w,
      height: upright.h,
      sizes: sizes.map((s) => s.width),
    });
  }
}

await writeFile(join(root, 'src/photos.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`images: ${made} made, ${skipped} already up to date; wrote src/photos.json`);
