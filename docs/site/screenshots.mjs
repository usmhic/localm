// Takes the site's screenshots (shots/<language>/*.webp) from the running app with demo data, so
// they always show the real product, once per language. The scenes are in shots.mjs.
//
//   npm run screenshots              all scenes in all languages
//   npm run screenshots -- home      only the scenes whose name contains "home"
//
// Needs a Chromium: npx playwright install chromium, or set CHROMIUM_PATH.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import app from './shots.mjs';

const only = process.argv[2] ?? '';
const devices = {
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 },
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ids = await app.ids();

// Sign in once per account, then reuse the session: the apps limit sign-ins per minute.
const sessions = { '': undefined };
for (const account of new Set(app.shots.map((shot) => shot.as).filter(Boolean))) {
  const context = await browser.newContext({ baseURL: app.base });
  const page = await context.newPage();
  await app.signIn(page, account);
  sessions[account] = await context.storageState();
  await context.close();
}

for (const lang of ['fr', 'en', 'ar', 'es']) {
  await mkdir(new URL(`shots/${lang}/`, import.meta.url), { recursive: true });
  const contexts = new Map();
  for (const shot of app.shots.filter((s) => s.name.includes(only))) {
    const key = `${shot.device}/${shot.as ?? ''}`;
    if (!contexts.has(key)) {
      const context = await browser.newContext({
        ...devices[shot.device],
        baseURL: app.base,
        locale: { fr: 'fr-MA', en: 'en-GB', ar: 'ar-MA', es: 'es-ES' }[lang],
        timezoneId: 'Africa/Casablanca',
        reducedMotion: 'reduce',
        storageState: sessions[shot.as ?? ''],
      });
      await context.addCookies(app.cookies?.(lang) ?? []);
      contexts.set(key, context);
    }
    const page = await contexts.get(key).newPage();
    await page.goto(shot.path(ids, lang), { waitUntil: 'networkidle' });
    if (shot.hide) await page.addStyleTag({ content: `${shot.hide}{display:none!important}` });
    if (shot.before) await shot.before(page, lang);
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 82 });
    await writeFile(new URL(`shots/${lang}/${shot.name}.webp`, import.meta.url), data, 'base64');
    console.info(`${lang}/${shot.name}`);
    await page.close();
  }
  for (const context of contexts.values()) await context.close();
}
await browser.close();
