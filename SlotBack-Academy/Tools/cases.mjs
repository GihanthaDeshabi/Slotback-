// Writes the feature map, the CSV template and the case pages of guide 08 from data.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { CASES, FEATURES } from './data.mjs';
import { dir, escape, GUIDES, read, root } from './lib.mjs';

const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
const csv = (rows) => `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
const HEAD = ['Case ID', 'Module', 'Title', 'Type', 'Setup', 'Steps', 'Expected on screen', 'Expected in the database', 'How to check', 'Clean up', 'Actual result', 'Status', 'Date', 'Evidence', 'Notes'];
const template = () => csv([HEAD, ...CASES.map((c) => [c.id, c.module, c.title, c.type, c.setup, c.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'), c.expect, c.saved, c.inspect, c.clean, '', '', '', '', ''])]);
const text = (value) => escape(value).replace(/`([^`]+)`/g, '<code>$1</code>');

export function writeCases() {
  fs.writeFileSync(path.join(dir('QA'), 'manual-test-template.csv'), template());
  // Your own results: created once, never written again.
  const mine = path.join(dir('Private'), 'manual-test-results.csv');
  fs.mkdirSync(dir('Private'), { recursive: true });
  if (!fs.existsSync(mine)) fs.writeFileSync(mine, template());

  fs.writeFileSync(path.join(dir('QA'), 'feature-map.md'), `# Feature map

${FEATURES.length} features and ${CASES.length} manual cases. Generated from \`Tools/data.mjs\` by \`npm run docs:pdf\`; \`npm run docs:verify\` checks that every named automated test exists. A dash means that no automated test covers the feature by name.

| ID | Module | Feature | Screen | Roles | Endpoint or event | Handler | Tables | Manual cases | Automated tests | Guides |
|---|---|---|---|---|---|---|---|---|---|---|
${FEATURES.map((f) => `| ${f.map((v, i) => (i === 9 ? v.map((t) => `\`${t.replace(/^apps\/api\/test\//, '').replace(/#$/, '')}\``).join('<br>') || '–' : Array.isArray(v) ? v.join(', ') : v)).join(' | ')} |`).join('\n')}
`);

  const guide = path.join(dir('Source'), '08-Manual-Testing-Workbook.md');
  if (!fs.existsSync(guide)) return;
  const modules = [...new Set(CASES.map((c) => c.module))];
  const pages = modules.map((m) => `## ${m}\n\n${CASES.filter((c) => c.module === m).map((c) => `<div class="case"><h4>${c.id} · ${text(c.title)}</h4><p><b>${c.type}.</b> <b>Setup:</b> ${text(c.setup)}</p><ol>${c.steps.map((s) => `<li>${text(s)}</li>`).join('')}</ol><p><b>Expected:</b> ${text(c.expect)}</p><p><b>Saved:</b> ${text(c.saved)}</p><p><b>Check:</b> ${text(c.inspect)}</p><p><b>Clean up:</b> ${text(c.clean)}</p><p class="mine">My result: <i class="box"></i>Pass <i class="box"></i>Fail <i class="box"></i>Blocked &nbsp; Date: ____________ &nbsp; Notes: ____________________________</p></div>`).join('\n\n')}`).join('\n\n');
  const current = read(guide);
  fs.writeFileSync(guide, current.replace(/<!-- cases:start -->[\s\S]*<!-- cases:end -->/, () => `<!-- cases:start -->\n\n${pages}\n\n<!-- cases:end -->`));
}

export function checkCases() {
  const issues = [];
  const ids = new Set(CASES.map((c) => c.id));
  if (ids.size !== CASES.length) issues.push('two manual cases share an ID');
  const covered = new Set(FEATURES.flatMap((f) => f[8]));
  for (const id of ids) if (!covered.has(id)) issues.push(`case ${id} belongs to no feature`);
  for (const f of FEATURES) {
    for (const id of f[8]) if (!ids.has(id)) issues.push(`${f[0]} names the unknown case ${id}`);
    for (const test of f[9]) {
      const [file, title] = test.split('#');
      if (!fs.existsSync(path.join(root, file)) || !read(path.join(root, file)).includes(title)) issues.push(`${f[0]} names a missing test: ${test}`);
    }
    for (const n of f[10].split(' ')) if (!GUIDES.some((g) => g.startsWith(n))) issues.push(`${f[0]} names the unknown guide ${n}`);
  }
  return issues;
}
