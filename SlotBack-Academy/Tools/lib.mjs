import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const academy = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const root = path.resolve(academy, '..');
export const dir = (name) => path.join(academy, name);
export const read = (file) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
export const GUIDES = [
  '01-Windows-Local-Setup', '02-Product-and-Feature-Map', '03-Salon-Walkthrough', '04-Physiotherapy-Walkthrough', '05-Tutoring-Walkthrough',
  '06-Vehicle-Service-Walkthrough', '07-Dental-Walkthrough', '08-Manual-Testing-Workbook', '09-System-Architecture', '10-Frontend-Engineering',
  '11-PostgreSQL-and-Prisma', '12-NestJS-Backend', '13-REST-API-and-Swagger', '14-Matching-and-Business-Logic', '15-Concurrency-and-Data-Integrity',
  '16-Real-Time-and-Notifications', '17-Security-and-Business-Isolation', '18-Automated-Testing-and-CI', '19-Debugging-and-Operations',
  '20-CV-Project-Entry', '21-GitHub-Repository-Guide', '22-LinkedIn-Project-Presentation', '23-Interview-and-Study-Guide', '24-Commercial-Roadmap',
];
export const titleOf = (markdown) => /^# (.+)$/m.exec(markdown)?.[1].trim() ?? '';
export const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Fenced code blocks whose first line names a real file, for example ```ts apps/api/src/core/slug.ts */
export function excerpts(markdown) {
  return [...markdown.matchAll(/^```(\w+) +(\S+)\n([\s\S]*?)^```/gm)].map(([, , file, code]) => ({ file, code }));
}
/** Every line of an excerpt must exist in the file, in the same order. A line with only "…" skips some. */
export function excerptProblem({ file, code }) {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) return `${file} does not exist`;
  const lines = read(target).split('\n').map((l) => l.trim());
  let at = 0;
  for (const wanted of code.split('\n').map((l) => l.trim()).filter((l) => l && l !== '…')) {
    const found = lines.indexOf(wanted, at);
    if (found < 0) return `${file} has no line "${wanted.slice(0, 80)}"`;
    at = found + 1;
  }
  return null;
}
