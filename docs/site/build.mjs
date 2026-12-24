// Builds the project website into dist/: the business pitch in every language, then the
// technical pages and the guides of docs/, in English. The engine files (build.mjs, check.mjs, pages.mjs, parts.mjs, ui.mjs,
// base.css, base.js, screenshots.mjs, share.mjs) are the engine; the project's own words and look are in
// site.mjs, pitch.*, theme.*, shots.mjs and content/. See README.md.
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import hljs from 'highlight.js';
import { Marked } from 'marked';
import { parse as parseYaml } from 'yaml';
import site from './site.mjs';
import * as pages from './pages.mjs';
import { allLanguages, languages, ui, words } from './ui.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const dist = join(here, 'dist');
const github = `https://github.com/${site.repo}`;
const cname = existsSync(join(root, 'CNAME'))
  ? (await readFile(join(root, 'CNAME'), 'utf8')).trim()
  : '';
const [owner, name] = site.repo.split('/');
// Pages works at any address because links between pages are relative. The full address is only for
// search engines and link previews: SITE_URL (set by the workflow), else CNAME, else github.io.
const siteUrl = (
  process.env.SITE_URL || (cname ? `https://${cname}` : `https://${owner}.github.io/${name}`)
).replace(/\/+$/, '');

const escape = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

/** The heading ids GitHub gives, so links to a section work here and there. */
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>|[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

const highlight = (code, lang) =>
  hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : escape(code);

/** Every guide, by the path of its Markdown file from the repository root. */
const guides = new Map();
for (const group of site.docs)
  for (const [id, source] of group.pages) guides.set(source, { id, source, group: group.id });

/** Markdown to HTML, with links pointing at this site where the target is part of it. */
async function renderGuide({ source }) {
  const headings = [];
  const seen = new Map();
  const images = new Set();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        let id = slug(text.replace(/[`*]|\]\([^)]*\)|\[/g, ''));
        const count = seen.get(id) ?? 0;
        seen.set(id, count + 1);
        if (count) id += `-${count}`;
        const html = this.parser.parseInline(tokens);
        if (depth === 2 || depth === 3)
          headings.push({ id, depth, html: html.replace(/<\/?a[^>]*>/g, '') });
        return depth === 1
          ? `<h1>${html}</h1>\n`
          : `<h${depth} id="${id}"><a class="anchor" href="#${id}">${html.replace(/<\/?a[^>]*>/g, '')}</a></h${depth}>\n`;
      },
      code({ text, lang }) {
        if (lang === 'mermaid') return `<pre class="mermaid">${escape(text)}</pre>\n`;
        return `<div class="code"><pre><code>${highlight(text, (lang ?? '').split(' ')[0])}</code></pre></div>\n`;
      },
      table(token) {
        const cells = (row, tag) =>
          row.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('');
        return `<div class="scroll"><table><thead><tr>${cells(token.header, 'th')}</tr></thead><tbody>${token.rows
          .map((r) => `<tr>${cells(r, 'td')}</tr>`)
          .join('')}</tbody></table></div>\n`;
      },
    },
  });
  const file = join(root, source);
  let html = marked.parse(await readFile(file, 'utf8'));
  html = html.replace(/\b(href|src|srcset)="([^"]*)"/g, (all, attribute, value) => {
    if (/^([a-z]+:|#|\/\/)/i.test(value)) return all;
    const [path, hash = ''] = decodeURI(value).split('#');
    const target = relative(root, resolve(dirname(file), path))
      .split('\\')
      .join('/');
    const anchor = hash ? `#${hash}` : '';
    if (attribute !== 'href') {
      images.add(target);
      return `${attribute}="{assets}/files/${target}"`;
    }
    const guide = guides.get(target) ?? guides.get(posix.join(target, 'README.md'));
    if (guide) return `href="{docs}/${guide.id}/${anchor}"`;
    if (!existsSync(join(root, target))) throw new Error(`${source}: broken link ${value}`);
    return `href="${github}/${extname(target) ? 'blob' : 'tree'}/main/${target}${anchor}"`;
  });
  for (const image of images) {
    await mkdir(dirname(join(dist, 'assets/files', image)), { recursive: true });
    await cp(join(root, image), join(dist, 'assets/files', image));
  }
  return { html, headings, hasMermaid: html.includes('class="mermaid"') };
}

/** Copies the typefaces' files for Latin and Arabic, and returns their @font-face rules. */
async function fonts() {
  let css = '';
  await mkdir(join(dist, 'assets/fonts'), { recursive: true });
  for (const entry of site.fonts) {
    const file = join(here, 'node_modules', entry);
    for (const [block] of (await readFile(file, 'utf8')).matchAll(/@font-face\s*{[^}]*}/g)) {
      const path = block.match(/url\(([^)]+\.woff2)\)/)?.[1];
      if (!path || !/-(latin|latin-ext|arabic)-/.test(path)) continue;
      await cp(join(dirname(file), path), join(dist, 'assets/fonts', basename(path)));
      css +=
        block.replace(/src:[^;]*;/, `src: url(fonts/${basename(path)}) format('woff2');`) + '\n';
    }
  }
  return css;
}

export async function build() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(join(dist, 'assets'), { recursive: true });
  const content = {};
  for (const lang of languages)
    content[lang.code] = (await import(`./content/${lang.code}.mjs?${Date.now()}`)).default;

  const css = [
    await fonts(),
    await readFile(join(here, 'base.css'), 'utf8'),
    await readFile(join(here, 'theme.css'), 'utf8'),
    await readFile(join(here, 'pitch.css'), 'utf8'),
  ];
  await writeFile(join(dist, 'assets/site.css'), css.join('\n'));
  await writeFile(
    join(dist, 'assets/site.js'),
    `${await readFile(join(here, 'base.js'), 'utf8')}\n${await readFile(join(here, 'theme.js'), 'utf8')}`,
  );
  await cp(join(here, 'shots'), join(dist, 'assets/shots'), { recursive: true });
  for (const file of Object.values(site.logo))
    await cp(join(root, file), join(dist, 'assets/logo', basename(file)));
  await cp(join(here, 'share'), join(dist, 'assets/share'), { recursive: true });
  await cp(
    join(here, 'node_modules/mermaid/dist/mermaid.min.js'),
    join(dist, 'assets/mermaid.min.js'),
  );

  // The API reference is optional. readOpenapi is for a contract that isn't a file of its own.
  const contract = site.openapi && (await readFile(join(root, site.openapi), 'utf8'));
  const spec = contract ? (site.readOpenapi ?? parseYaml)(contract) : null;
  const rendered = new Map();
  for (const guide of guides.values()) rendered.set(guide.id, await renderGuide(guide));

  const urls = [];
  /** Writes a page at an address of the site, and fills in the relative paths it needs. */
  const write = async (address, page, context) => {
    const up = address
      .split('/')
      .map(() => '..')
      .join('/');
    const html = pages
      .layout({ ...context, siteUrl, page })
      // French puts a space before these signs, and it must not break the line.
      .replace(/ (?=[:;?!»%][\s<"])/g, context.code === 'fr' ? '\u00a0' : ' ')
      .replaceAll('{assets}', `${up}/assets`)
      .replaceAll('{docs}', `${up}/docs`)
      .replaceAll('{root}', up);
    await mkdir(join(dist, address), { recursive: true });
    await writeFile(join(dist, address, 'index.html'), html);
    urls.push(`${siteUrl}/${address}/`);
  };
  const shared = { site, github, escape, highlight, guides, rendered, spec, languages };

  for (const { code, dir } of languages) {
    const context = { ...shared, code, dir, path: '', t: ui[code], c: content[code] };
    await write(code, pages.pitch(context), context);
  }

  // A language the pitch doesn't have, or no longer has, leads to the default one.
  for (const { code } of allLanguages.filter((language) => !languages.includes(language))) {
    await mkdir(join(dist, code), { recursive: true });
    await writeFile(
      join(dist, code, 'index.html'),
      pages.moved(`../${site.defaultLang}/`, `${siteUrl}/${site.defaultLang}/`),
    );
  }

  const english = {
    ...shared,
    code: 'en',
    dir: 'ltr',
    t: { ...ui.en, ...words },
    c: { ...content.en, ...(await import(`./content/tech.mjs?${Date.now()}`)).default },
  };
  const technical = [
    ['tech', pages.tech(english)],
    ['contribute', pages.contribute(english)],
    ['ai', pages.ai(english)],
    ['docs', pages.docsIndex(english)],
    ...(spec ? [['docs/api-reference', pages.apiReference(english)]] : []),
    ...[...guides.values()].map((guide) => [`docs/${guide.id}`, pages.guide(english, guide)]),
  ];
  for (const [path, page] of technical) {
    await write(path, page, { ...english, path });
    if (path === 'ai') continue;
    for (const { code } of languages) {
      const old = join(dist, code, path);
      await mkdir(old, { recursive: true });
      const to = `${'../'.repeat(path.split('/').length + 1)}${path}/`;
      await writeFile(join(old, 'index.html'), pages.moved(to, `${siteUrl}/${path}/`));
    }
  }

  await writeFile(
    join(dist, 'index.html'),
    pages.chooser({ site, siteUrl, languages, content, escape }),
  );
  await writeFile(
    join(dist, '404.html'),
    pages.notFound({ site, siteUrl, languages, ui, content, escape }),
  );
  await writeFile(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`,
  );
  await writeFile(
    join(dist, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`,
  );
  await writeFile(join(dist, '.nojekyll'), '');
  if (cname) await cp(join(root, 'CNAME'), join(dist, 'CNAME'));
  console.info(`Built ${urls.length} pages for ${siteUrl}`);
}

await build();

if (process.argv.includes('--serve')) {
  const types = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
  };
  createServer(async (request, response) => {
    let file = join(dist, posix.normalize(decodeURI(new URL(request.url, 'http://x').pathname)));
    if (existsSync(file) && (await stat(file)).isDirectory()) file = join(file, 'index.html');
    const found = existsSync(file);
    response.writeHead(found ? 200 : 404, {
      'content-type': types[extname(found ? file : '.html')] ?? 'application/octet-stream',
    });
    response.end(await readFile(found ? file : join(dist, '404.html')));
  }).listen(process.env.PORT ?? 4321, () =>
    console.info(`http://localhost:${process.env.PORT ?? 4321}`),
  );
  let timer;
  for (const folder of [here, join(here, 'content'), join(root, 'docs')])
    if ((await readdir(folder)).length)
      watch(folder, (_, file) => {
        if (!file || file.startsWith('dist')) return;
        clearTimeout(timer);
        timer = setTimeout(() => build().catch(console.error), 200);
      });
}
