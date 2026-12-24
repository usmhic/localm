// Checks the built site: the pitch says the same things in every language, and every link, image and section
// link leads somewhere. Runs after each build, on every pull request.
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import site from './site.mjs';
import { languages, ui } from './ui.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const problems = [];

/** The shape of a value: same keys and list lengths, texts not empty. */
function compare(a, b, path) {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b))
    return problems.push(`${path}: different type`);
  if (typeof b === 'string') return b.trim() || !a.trim() || problems.push(`${path}: empty`);
  if (a === null || typeof a !== 'object') return;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(key in a) || !(key in b)) problems.push(`${path}.${key}: missing in one language`);
    else compare(a[key], b[key], `${path}.${key}`);
  }
}
const reference = (await import(`./content/${site.defaultLang}.mjs`)).default;
for (const { code } of languages) {
  compare(reference, (await import(`./content/${code}.mjs`)).default, `content/${code}`);
  compare(ui[site.defaultLang], ui[code], `ui.${code}`);
}

const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html'));
const ids = new Map();
const pages = new Map();
for (const file of files) {
  const html = await readFile(join(dist, file), 'utf8');
  pages.set(join(dist, file), html);
  ids.set(join(dist, file), new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])));
}
for (const [file, html] of pages) {
  const at = file.slice(dist.length + 1);
  if (
    /\{(assets|docs|root)\}|undefined|\[object Object\]/.test(
      html.replace(/<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>/g, ''),
    )
  )
    problems.push(`${at}: unfilled placeholder`);
  for (const [, value] of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    if (/^([a-z]+:|\/\/)/i.test(value)) continue;
    const [path, hash] = decodeURI(value).split('#');
    let target = path ? resolve(dirname(file), path) : file;
    if (path.endsWith('/') || (path && existsSync(join(target, 'index.html'))))
      target = join(target, 'index.html');
    if (!existsSync(target)) problems.push(`${at}: ${value} does not exist`);
    else if (hash && ids.has(target) && !ids.get(target).has(hash))
      problems.push(`${at}: no section ${value}`);
  }
}
if (problems.length) {
  console.error([...new Set(problems)].slice(0, 60).join('\n'));
  console.error(`${problems.length} problem(s)`);
  process.exit(1);
}
console.info(
  `Checked ${files.length} pages: every link works, and the pitch is complete (${languages.map((l) => l.code).join(', ')}).`,
);
