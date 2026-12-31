// npm run docs:pdf [-- 03 09]   Markdown in Source/ becomes A4 PDFs in PDF/. Needs no running app and no network.
// npm run docs:pdf -- --diagrams   also draws Diagrams/*.mmd again as SVG.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { Marked } from 'marked';
import { writeCases } from './cases.mjs';
import { dir, escape, GUIDES, read, root, titleOf } from './lib.mjs';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const wanted = args.filter((a) => /^\d\d/.test(a)).map((a) => a.slice(0, 2));
const font = (pkg, file) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, 'node_modules/@fontsource-variable', pkg, 'files', file)).toString('base64')}`;
const FONTS = `
@font-face{font-family:Body;src:url(${font('dm-sans', 'dm-sans-latin-wght-normal.woff2')}) format('woff2');font-weight:100 1000}
@font-face{font-family:Display;src:url(${font('fraunces', 'fraunces-latin-wght-normal.woff2')}) format('woff2');font-weight:100 900}`;
const CSS = `
@page{size:A4;margin:20mm 17mm 19mm}
@page wide{size:A4 landscape;margin:17mm 14mm 16mm}
*{box-sizing:border-box}
body{font:10.2pt/1.52 Body,'Segoe UI',sans-serif;color:#152f2a;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1,h2{font-family:Display,Georgia,serif;font-weight:560;color:#124938;letter-spacing:-.01em}
h1{font-size:28pt;line-height:1.12;margin:0 0 4mm}
h2{font-size:17pt;line-height:1.2;margin:7mm 0 2.2mm;padding-top:2.5mm;border-top:.5pt solid #c9d3c9;break-after:avoid}
h3{font-size:11.8pt;margin:5.5mm 0 1.5mm;color:#17604a;break-after:avoid}
h4{font-size:10.2pt;margin:4mm 0 1mm;break-after:avoid}
p{margin:0 0 2.6mm;orphans:3;widows:3}ul,ol{margin:0 0 3mm;padding-left:6mm}li{margin-bottom:1mm;break-inside:avoid}li>p{margin:0 0 1mm}
a{color:#17604a;text-decoration-color:#9db8ae}strong{font-weight:680}
code{font:.88em Consolas,'Cascadia Mono',monospace;background:#eef3ec;border-radius:2pt;padding:.3pt 2.2pt;overflow-wrap:anywhere}
.code{margin:3mm 0 4mm;border:.6pt solid #dde4dc;border-left:2.4pt solid #4f9f7c;border-radius:3pt;background:#f8faf6;break-inside:avoid}
.code .file{font:7.6pt Consolas,monospace;color:#566863;border-bottom:.6pt solid #dde4dc;padding:1.1mm 3mm;overflow-wrap:anywhere}
pre{margin:0;padding:2.2mm 3mm;white-space:pre-wrap;overflow-wrap:anywhere;font-size:8.3pt;line-height:1.45}pre code{font:8.3pt/1.45 Consolas,monospace;background:none;padding:0}
.long{break-inside:auto}.c{color:#6d7f79}.s{color:#a6431a}.k{color:#4f3b92}
table{width:100%;border-collapse:collapse;margin:2.5mm 0 4.5mm;font-size:8.7pt;line-height:1.42}thead{display:table-header-group}tr{break-inside:avoid}
th{background:#124938;color:#fff;text-align:left;font-weight:620;padding:1.5mm 2mm}td{padding:1.4mm 2mm;border-bottom:.5pt solid #dde4dc;vertical-align:top;overflow-wrap:break-word}td code,th code{overflow-wrap:anywhere}th code{background:none;color:#e1f794;padding:0}p:has(+.code),p:has(+table),p:has(+ul),p:has(+ol){break-after:avoid}
table:not(:has(tbody tr:nth-child(8))){break-inside:avoid}
tbody tr:nth-child(even) td{background:#f8faf6}
blockquote{margin:3mm 0 4mm;padding:2.6mm 4mm;background:#ebf3ec;border-radius:3pt;break-inside:avoid}blockquote p:last-child{margin:0}
figure{margin:4mm 0 5mm;text-align:center;break-inside:avoid}figure img{max-width:100%;max-height:172mm;border-radius:3pt}figure.shot img{border:.6pt solid #c9d3c9;max-height:84mm}figure.phone img{border:.6pt solid #c9d3c9;max-height:88mm}
figcaption{font-size:8.4pt;color:#566863;margin-top:1.6mm}
.cover{background:#124938;color:#fff;border-radius:5pt;padding:11mm 10mm 9mm;margin-bottom:6mm}.cover h1{color:#fff}.cover .n{color:#e1f794;font-weight:650;letter-spacing:.09em;font-size:8.6pt;text-transform:uppercase;margin-bottom:3mm}.cover p{color:#cfe0d7;margin:0;font-size:11.4pt;line-height:1.45}
nav{border:.6pt solid #dde4dc;border-radius:4pt;padding:4mm 6mm;margin-bottom:5mm;break-inside:avoid}nav b{display:block;margin-bottom:1.5mm;color:#124938}nav ol{columns:2;column-gap:9mm;margin:0;padding-left:5mm;font-size:9.4pt}nav a{text-decoration:none}
.wide{page:wide}.wide table{font-size:8.2pt}.wide h2:first-child{margin-top:0}td code.short,.wide td:first-child code{white-space:nowrap}
.case{border:.7pt solid #c9d3c9;border-radius:4pt;padding:3mm 4mm;margin:0 0 4mm;break-inside:avoid}.case h4{margin:0 0 1.5mm;font-size:10.6pt;color:#124938}.case p,.case ol{font-size:9pt;margin:0 0 1.3mm}.case .mine{margin-top:2mm;padding-top:2mm;border-top:.6pt dashed #9db8ae;font-size:8.8pt;color:#566863}
.box{display:inline-block;width:3.2mm;height:3.2mm;border:.8pt solid #566863;border-radius:1pt;vertical-align:-.4mm;margin:0 1mm 0 3mm}`;

const paint = (code, lang) => {
  if (!['ts', 'tsx', 'js', 'sql', 'powershell', 'prisma'].includes(lang)) return escape(code);
  const comment = lang === 'sql' ? '--[^\\n]*' : lang === 'powershell' ? '#[^\\n]*' : '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*';
  const words = lang === 'sql' ? 'SELECT|FROM|WHERE|JOIN|LEFT|ON|ORDER|GROUP|BY|AS|AND|OR|IN|LIMIT|UPDATE|SET|ALTER|TABLE|ADD|CONSTRAINT|EXCLUDE|USING|WITH|CREATE|UNIQUE|INDEX|FOR|BEGIN|READ|ONLY|ROLLBACK|CHECK|NOT|NULL|IS|COUNT|FILTER'
    : 'const|let|return|if|else|for|of|in|async|await|function|class|export|import|from|new|throw|try|catch|extends|implements|private|readonly|constructor|model|enum|type|interface|static|abstract';
  const token = new RegExp(`(?<c>${comment})|(?<s>'(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*"|\`[^\`]*\`)|(?<k>\\b(?:${words})\\b)`, 'g');
  let out = ''; let at = 0;
  for (const m of code.matchAll(token)) {
    const kind = m.groups.c ? 'c' : m.groups.s ? 's' : 'k';
    out += `${escape(code.slice(at, m.index))}<span class="${kind}">${escape(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + escape(code.slice(at));
};
const anchor = (text) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function html(name) {
  const markdown = read(path.join(dir('Source'), `${name}.md`));
  const title = titleOf(markdown);
  let figure = 0;
  const marked = new Marked({ gfm: true });
  marked.use({ renderer: {
    heading({ tokens, depth }) { const inner = this.parser.parseInline(tokens); return `<h${depth} id="${anchor(inner)}">${inner}</h${depth}>\n`; },
    code({ text, lang }) {
      const [kind = '', file] = (lang ?? '').split(/\s+/);
      return `<div class="code${text.split('\n').length > 38 ? ' long' : ''}">${file ? `<div class="file">${escape(file)}</div>` : ''}<pre><code>${paint(text, kind)}</code></pre></div>\n`;
    },
    image({ href, text }) {
      const file = path.resolve(dir('Source'), href);
      const kind = href.endsWith('.svg') ? '' : /-(join|offer|held)\.png$|phone/.test(href) ? 'phone' : 'shot';
      return `<figure class="${kind}"><img src="${pathToFileURL(file)}" alt="${escape(text)}"><figcaption>Figure ${++figure}. ${escape(text)}</figcaption></figure>`;
    },
  } });
  const short = (html) => html.replace(/<code>([^<]{1,24})<\/code>/g, '<code class="short">$1</code>');
  const body = short(marked.parse(markdown.replace(/^# .+\n/m, '')).replaceAll('<p><figure', '<figure').replaceAll('</figure></p>', '</figure>'));
  const lead = /^\s*<p>([\s\S]*?)<\/p>/.exec(body);
  const rest = lead ? body.slice(lead[0].length) : body;
  const sections = [...rest.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  const contents = sections.length > 4 ? `<nav aria-label="Contents"><b>In this guide</b><ol>${sections.map(([, id, text]) => `<li><a href="#${id}">${text.replace(/<[^>]+>/g, '').replace(/^\d+[ab]?\. /, '')}</a></li>`).join('')}</ol></nav>` : '';
  return { title, page: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${FONTS}${CSS}</style></head><body><header class="cover"><div class="n">SlotBack Academy · Guide ${name.slice(0, 2)}</div><h1>${escape(title)}</h1><p>${lead?.[1] ?? ''}</p></header>${contents}<main>${rest}</main></body></html>` };
}

async function drawDiagrams(browser) {
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><style>${FONTS}</style><body></body>`);
  await page.addScriptTag({ path: path.join(path.dirname(require.resolve('mermaid/package.json')), 'dist/mermaid.min.js') });
  for (const file of fs.readdirSync(dir('Diagrams')).filter((f) => f.endsWith('.mmd'))) {
    const svg = await page.evaluate(async ([id, source]) => {
      window.mermaid.initialize({ startOnLoad: false, theme: 'base', fontFamily: 'Segoe UI, sans-serif', flowchart: { htmlLabels: false }, themeVariables: { primaryColor: '#ebf3ec', primaryBorderColor: '#4f9f7c', primaryTextColor: '#152f2a', lineColor: '#566863', secondaryColor: '#fdf3ea', tertiaryColor: '#f8faf6', fontSize: '15px', actorBkg: '#124938', actorTextColor: '#ffffff', actorBorder: '#124938', noteBkgColor: '#fdf3ea', noteBorderColor: '#d2683c', signalColor: '#152f2a', signalTextColor: '#152f2a' } });
      return (await window.mermaid.render(id, source)).svg;
    }, [`d-${path.basename(file, '.mmd')}`, read(path.join(dir('Diagrams'), file))]);
    // Inside <img> a percentage width has nothing to refer to: use the drawing's own size.
    const [, , , w, h] = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
    fs.writeFileSync(path.join(dir('Diagrams'), file.replace('.mmd', '.svg')), `${svg.replace(/width="100%"/, `width="${Math.ceil(w)}" height="${Math.ceil(h)}"`).replaceAll('<br>', '<br/>')}\n`);
    console.log(`  drew ${file.replace('.mmd', '.svg')}`);
  }
  await page.close();
}

writeCases();
const browser = await chromium.launch();
try {
  const missing = fs.readdirSync(dir('Diagrams')).some((f) => f.endsWith('.mmd') && !fs.existsSync(path.join(dir('Diagrams'), f.replace('.mmd', '.svg'))));
  if (args.includes('--diagrams') || missing) await drawDiagrams(browser);
  fs.mkdirSync(dir('PDF'), { recursive: true });
  fs.mkdirSync(dir('.cache'), { recursive: true });
  const failed = [];
  const todo = GUIDES.filter((g) => !wanted.length || wanted.includes(g.slice(0, 2)));
  // Three pages at a time keeps a small laptop responsive.
  await Promise.all([0, 1, 2].map(async (lane) => {
    for (const name of todo.filter((_, i) => i % 3 === lane)) {
      try {
        const { title, page: markup } = html(name);
        const temporary = path.join(dir('.cache'), `${name}.html`);
        fs.writeFileSync(temporary, markup);
        const page = await browser.newPage();
        await page.goto(pathToFileURL(temporary).href);
        await page.evaluate(() => document.fonts.ready);
        const small = 'font:7.5px Segoe UI,sans-serif;color:#566863;width:100%;padding:0 17mm;display:flex;justify-content:space-between';
        await page.pdf({
          path: path.join(dir('PDF'), `${name}.pdf`), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, tagged: true, outline: true,
          headerTemplate: '<span></span>', footerTemplate: `<div style="${small}"><span>${escape(title)}</span><span>SlotBack Academy · <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
        });
        await page.close();
        console.log(`  ${name}.pdf`);
      } catch (error) { failed.push(name); console.error(`  FAILED ${name}: ${error.message}`); }
    }
  }));
  console.log(`${todo.length - failed.length} of ${todo.length} PDFs written to SlotBack-Academy/PDF`);
  if (failed.length) process.exitCode = 1;
} finally { await browser.close(); }
