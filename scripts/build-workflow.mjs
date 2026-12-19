import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const source = await readFile(new URL('src/update-readme.mjs', root), 'utf8');
const template = await readFile(new URL('src/workflow.yml.in', root), 'utf8');
const file = new URL('.github/workflows/update-readme.yml', root);
const expected = template.replace('__SCRIPT__', source.trimEnd().split('\n').map(line => line ? '          ' + line : '').join('\n'));
if (process.argv.includes('--check')) {
  if ((await readFile(file, 'utf8')).replaceAll('\r\n', '\n') !== expected.replaceAll('\r\n', '\n')) {
    throw new Error('Run node scripts/build-workflow.mjs to regenerate the workflow.');
  }
} else {
  await writeFile(file, expected.replaceAll('\r\n', '\n'));
}
