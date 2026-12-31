// Lint, types and unit tests. The steps are independent, so they run side by side (at most two).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { bin, root, run } from './lib.mjs';

run(process.execPath, [bin('prisma'), 'generate'], { cwd: path.join(root, 'apps/api'), stdio: 'ignore' });
run(process.execPath, [bin('next'), 'typegen'], { cwd: path.join(root, 'apps/web'), stdio: 'ignore' });

const steps = [
  ['types (web)', 'typescript:tsc', ['--noEmit'], 'apps/web'],
  ['types (api)', 'typescript:tsc', ['--noEmit'], 'apps/api'],
  ['lint (web)', 'eslint', ['src'], 'apps/web'],
  ['lint (api)', 'eslint', ['src', 'test'], 'apps/api'],
  ['unit tests', 'jest', ['--selectProjects', 'unit'], 'apps/api'],
];
let failed = false;
async function worker() {
  for (let step = steps.shift(); step; step = steps.shift()) {
    const [name, command, args, cwd] = step;
    const began = Date.now();
    const output = [];
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [bin(command, cwd), ...args], { cwd: path.join(root, cwd) });
      child.stdout.on('data', (d) => output.push(d));
      child.stderr.on('data', (d) => output.push(d));
      child.on('close', resolve);
    });
    console.log(`${code === 0 ? 'PASS' : 'FAIL'}  ${name}  ${((Date.now() - began) / 1000).toFixed(1)}s`);
    if (code !== 0 || name === 'unit tests') console.log(Buffer.concat(output).toString());
    if (code !== 0) failed = true;
  }
}
await Promise.all([worker(), worker()]);
process.exitCode = failed ? 1 : 0;
