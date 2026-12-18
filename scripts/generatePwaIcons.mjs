// Run with node scripts/generatePwaIcons.mjs after changing public/favicon.svg.
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const source = await readFile('public/favicon.svg', 'utf8');
// The OS supplies the silhouette on Apple and maskable launchers.
const fullBleed = source.replace(/ rx="\d+"/, '');
const badge = source.replace(/<rect[^>]+\/>/, '');

async function render(svg, size, file) {
    // Rasterize the vector at twice the target resolution for antialiasing.
    const density = 72 * 2 * size / 512;
    await sharp(Buffer.from(svg), { density })
        .resize(size, size)
        .png()
        .toFile(`public/${file}`);
}

for (const size of [48, 72, 96, 144, 192, 512, 1024]) {
    await render(source, size, `icons/icon-${size}.png`);
}
for (const size of [192, 512]) {
    await render(fullBleed, size, `icons/maskable-${size}.png`);
}
await render(fullBleed, 180, 'apple-touch-icon.png');
await render(badge, 72, 'icons/badge-72.png');
