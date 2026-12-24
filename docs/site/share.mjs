// Makes the pictures shown when someone shares a link (share/<language>.jpg, 1200 × 630): the top of
// each pitch, as it is in dist/. Run after a build, when the opening of the pitch changes:
//
//   npm run build && npm run share
//
// Needs a Chromium: npx playwright install chromium, or set CHROMIUM_PATH.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { languages } from './ui.mjs';

const at = (path) => new URL(path, import.meta.url);
await mkdir(at('share/'), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  reducedMotion: 'reduce',
});
for (const { code } of languages) {
  await page.goto(at(`dist/${code}/index.html`).href);
  await page.evaluate(() => {
    document.documentElement.classList.add('share');
    return document.fonts.ready;
  });
  await page.screenshot({
    path: fileURLToPath(at(`share/${code}.jpg`)),
    type: 'jpeg',
    quality: 88,
  });
  console.info(`share/${code}.jpg`);
}
await browser.close();
