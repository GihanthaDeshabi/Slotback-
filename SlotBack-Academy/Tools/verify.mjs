// npm run docs:verify   Checks sources and PDFs, draws previews, writes QA/pdf-manifest.md. Changes no guide and no test record.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import dotenv from 'dotenv';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { checkCases } from './cases.mjs';
import { academy, dir, excerptProblem, excerpts, GUIDES, read, root, titleOf } from './lib.mjs';

const require = createRequire(import.meta.url);
const pdfjs = path.dirname(require.resolve('pdfjs-dist/package.json'));
const flat = (text) => text.replace(/\s+/g, '').toLowerCase();

/** Values that must never appear in shareable files. They are compared, never printed. */
const secrets = [];
if (fs.existsSync(path.join(root, '.env'))) {
  for (const [key, value] of Object.entries(dotenv.parse(read(path.join(root, '.env'))))) if (/SECRET|DB_PASSWORD/.test(key) && value.length > 7) secrets.push(value);
}
const practice = path.join(root, '.local/practice.json');
if (fs.existsSync(practice)) secrets.push(JSON.parse(read(practice)).password);
const LEAKS = [[/[A-Z]:\\Users\\(?!<)[\w.-]+/i, 'a personal Windows path'], [/\/(?:offer|receipt)#[\w-]{20,}/, 'a customer link'], [/eyJ[\w-]{10,}\.[\w-]{10,}\./, 'a session token'], [/[\w.+-]+@(?:gmail|outlook|hotmail|yahoo)\.\w+/i, 'a personal email address'], [/postgres(?:ql)?:\/\/[^\s:<]+:(?!<|ci-only)[^\s@]+@/, 'a database password']];
const PLACEHOLDERS = /\b(?:TODO|TBD|FIXME|XXX|lorem ipsum|coming soon)\b/i;
const leaks = (text) => [...LEAKS.filter(([pattern]) => pattern.test(text)).map(([, what]) => `contains ${what}`), ...(secrets.some((s) => text.includes(s)) ? ['contains a local secret'] : [])];

const inPlace = (base, href) => fs.existsSync(path.resolve(base, decodeURI(href.split('#')[0])));
function sourceIssues(name) {
  const file = path.join(dir('Source'), `${name}.md`);
  if (!fs.existsSync(file)) return ['no source file'];
  const text = read(file);
  const issues = leaks(text);
  if (PLACEHOLDERS.test(text)) issues.push(`placeholder "${PLACEHOLDERS.exec(text)[0]}"`);
  for (const e of excerpts(text)) { const problem = excerptProblem(e); if (problem) issues.push(`excerpt: ${problem}`); }
  const prose = text.replace(/^```[\s\S]*?^```/gm, '');
  for (const [, href] of prose.matchAll(/\]\(([^)\s]+\.svg)\)/g)) {
    const file = path.join(dir('Source'), href);
    const size = fs.existsSync(file) && /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"[^>]*width="(\d+)" height="(\d+)"/.exec(read(file).slice(0, 2000));
    if (!size || Math.ceil(size[1]) !== Number(size[3]) || Math.ceil(size[2]) !== Number(size[4])) issues.push(`diagram ${href} has no usable size`);
  }
  for (const [, href] of prose.matchAll(/\]\(([^)\s]+)\)/g)) if (!/^(https?:|#)/.test(href) && !inPlace(dir('Source'), href)) issues.push(`broken link ${href}`);
  // `apps/api/src/x.ts` must exist; `apps/api/src/x.ts#symbol` must also contain the symbol.
  for (const [, file2, symbol] of prose.matchAll(/`((?:apps|e2e|scripts|docs|SlotBack-Academy|\.github)\/[\w@.()[\]/-]+\.\w+)(?:#([\w$.]+))?`/g)) {
    const target = path.join(root, file2);
    if (/\/(Private|PDF)\//.test(file2)) continue;
    if (!fs.existsSync(target)) issues.push(`missing file ${file2}`);
    else if (symbol && !read(target).includes(symbol.split('.').at(-1))) issues.push(`${file2} has no ${symbol}`);
  }
  return issues;
}

const rows = [];
const browser = await chromium.launch();
const previews = dir('.cache/previews');
fs.mkdirSync(previews, { recursive: true });
const viewer = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
// pdf.js runs from this computer: a small in-memory site serves the two script files and the PDFs.
await viewer.route('http://pdf.local/**', (route) => {
  const name = new URL(route.request().url()).pathname.slice(1);
  if (!name) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><canvas></canvas></body>' });
  const file = name.endsWith('.mjs') ? path.join(pdfjs, 'legacy/build', name) : path.join(dir('PDF'), name);
  return route.fulfill({ contentType: name.endsWith('.mjs') ? 'text/javascript' : 'application/pdf', body: fs.readFileSync(file) });
});
await viewer.goto('http://pdf.local/');

const bodies = new Map();
for (const name of GUIDES) {
  const issues = sourceIssues(name);
  const file = path.join(dir('PDF'), `${name}.pdf`);
  let pages = 0;
  if (!fs.existsSync(file)) issues.push('PDF not generated');
  else {
    const bytes = fs.readFileSync(file);
    if (bytes.subarray(0, 5).toString() !== '%PDF-') issues.push('not a PDF file');
    else {
      const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0, standardFontDataUrl: `${pathToFileURL(path.join(pdfjs, 'standard_fonts')).href}/` }).promise;
      pages = doc.numPages;
      const texts = [];
      for (let i = 1; i <= pages; i++) texts.push((await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str ?? '').join(' '));
      const all = texts.join('\n');
      const source = read(path.join(dir('Source'), `${name}.md`));
      if (!flat(all).includes(flat(titleOf(source)))) issues.push('title is not in the text');
      if (all.length < 2500) issues.push('very little text');
      bodies.set(name, flat(all));
      texts.forEach((t, i) => { if (t.length < 120) issues.push(`page ${i + 1} is almost blank`); });
      for (const [, heading] of source.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^## (.+)$/gm)) if (!flat(all).includes(flat(heading.replace(/[`*]/g, '')))) issues.push(`heading missing: ${heading}`);
      issues.push(...leaks(all));
      // Drawn in a real browser, so a clipped or empty page is visible to a reader of the previews.
      const wantedImages = [...source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].length;
      const drawn = await viewer.evaluate(async ([pdf, count]) => {
        const lib = await import('http://pdf.local/pdf.mjs');
        lib.GlobalWorkerOptions.workerSrc = 'http://pdf.local/pdf.worker.mjs';
        const doc = await lib.getDocument({ url: `http://pdf.local/${pdf}`, verbosity: 0 }).promise;
        const sheets = [];
        const per = 6;
        for (let first = 1; first <= count; first += per) {
          const sheet = document.createElement('canvas');
          sheet.width = 3 * 620; sheet.height = 2 * 880;
          const c = sheet.getContext('2d'); c.fillStyle = '#9aa'; c.fillRect(0, 0, sheet.width, sheet.height);
          for (let i = first; i < first + per && i <= count; i++) {
            const page = await doc.getPage(i);
            const size = page.getViewport({ scale: 1 });
            const view = page.getViewport({ scale: Math.min(610 / size.width, 870 / size.height) });
            const one = document.createElement('canvas'); one.width = view.width; one.height = view.height;
            await page.render({ canvasContext: one.getContext('2d'), viewport: view }).promise;
            c.drawImage(one, ((i - first) % 3) * 620 + 5, Math.floor((i - first) / 3) * 880 + 5);
          }
          sheets.push(sheet.toDataURL('image/jpeg', 0.82));
        }
        return sheets;
      }, [`${name}.pdf`, pages]);
      drawn.forEach((url, i) => fs.writeFileSync(path.join(previews, `${name}-${i + 1}.jpg`), Buffer.from(url.split(',')[1], 'base64')));
      for (const [, href] of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) if (!inPlace(dir('Source'), href)) issues.push(`missing image ${href}`);
      if (wantedImages && !bytes.includes('/Image') && !bytes.includes('/XObject')) issues.push('no picture was embedded');
    }
  }
  rows.push({ name, pages, issues });
  console.log(`${issues.length ? 'ISSUE' : 'ok   '} ${name} ${pages} pages${issues.map((i) => `\n        - ${i}`).join('')}`);
}
await browser.close();

const general = [];
const extra = fs.existsSync(dir('PDF')) ? fs.readdirSync(dir('PDF')).filter((f) => !GUIDES.includes(f.replace(/\.pdf$/, ''))) : [];
if (extra.length) general.push(`unexpected files in PDF/: ${extra.join(', ')}`);
if (new Set(bodies.values()).size !== bodies.size) general.push('two guides have the same text');
general.push(...checkCases());
// Everything that could be published: no secrets, no personal paths, no broken local links.
const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((e) => (['Private', 'PDF', '.cache'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(folder, e.name)) : [path.join(folder, e.name)]));
for (const file of [...walk(academy), path.join(root, 'README.md'), path.join(root, 'PROGRESS.md')].filter((f) => /\.(md|csv|sql|ps1|mmd|json|mjs)$/.test(f))) {
  const text = read(file);
  const name = path.relative(root, file).replaceAll('\\', '/');
  if (!file.endsWith('verify.mjs')) for (const issue of leaks(text)) general.push(`${name} ${issue}`);
  if (file.endsWith('.md') && !name.includes('/Source/')) for (const [, href] of text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/\]\(([^)\s]+)\)/g)) if (!/^(https?:|#)/.test(href) && !/(PDF|Private)\//.test(href) && !inPlace(path.dirname(file), href)) general.push(`${name}: broken link ${href}`);
}
const good = rows.filter((r) => !r.issues.length).length;
fs.writeFileSync(path.join(dir('QA'), 'pdf-manifest.md'), `# PDF manifest

Written by \`npm run docs:verify\` on ${new Date().toISOString().slice(0, 10)}. ${good} of ${GUIDES.length} guides passed every automatic check: signature, page count, title, headings, blank pages, links, pictures, code excerpts against the real files, placeholders and secrets.

| File | Pages | Status | Issues |
|---|---|---|---|
${rows.map((r) => `| PDF/${r.name}.pdf | ${r.pages || '–'} | ${r.issues.length ? 'Issue' : 'Verified'} | ${r.issues.join('; ').replaceAll('|', '/') || 'None'} |`).join('\n')}

Other checks: ${general.length ? general.join('; ') : 'no issue'}.
`);
if (general.length) console.log(`General issues:\n  - ${general.join('\n  - ')}`);
console.log(`${good} of ${GUIDES.length} verified. Previews: ${path.relative(root, previews)}`);
if (good !== GUIDES.length || general.length) process.exitCode = 1;
