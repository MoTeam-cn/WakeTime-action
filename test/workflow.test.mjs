import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workflow = await readFile(new URL('../.github/workflows/update-readme.yml', import.meta.url), 'utf8');
const embedded = workflow.match(/<<'WAKA_NODE'\r?\n([\s\S]+?)^          WAKA_NODE$/m)?.[1];
assert.ok(embedded, 'Generated workflow must contain the executable inline script.');
const entry = embedded.replace(/^ {10}/gm, '');
const before = '# Profile\n\n<!--START_SECTION:waka-->\nold\n<!--END_SECTION:waka-->\n\nContacts stay.\n';

function run(cwd, status) {
  const preload = "globalThis.fetch = async (url, init) => {" +
    "if (url.href !== 'https://waka.example.com/v1/users/current/stats/last_7_days' || init.headers.authorization !== 'Bearer fake' || init.redirect !== 'manual') throw new Error('Unexpected request');" +
    "return new Response(JSON.stringify({data:{total_seconds:3600,languages:[{name:'TypeScript',total_seconds:3600,percent:100}],projects:[{name:'private-project'}]}}), {status:" + status + "}); };";
  return spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload), '--input-type=module'], {
    cwd,
    encoding: 'utf8',
    input: entry,
    env: { ...process.env, WAKA_README_RUN: '1', WAKA_BASE: 'https://waka.example.com', WAKA_RANGE: 'last_7_days', WAKA_TOP: '5', WAKA_KEY: 'fake' },
  });
}

test('generated runner updates README once, preserves other text, and leaves failure unchanged', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'waka-readme-test-'));
  const file = join(cwd, 'README.md');
  await writeFile(file, before);
  const first = run(cwd, 200);
  assert.equal(first.status, 0, first.stderr);
  const rendered = await readFile(file, 'utf8');
  assert.match(rendered, /TypeScript.*100\.00 %/);
  assert.match(rendered, /Contacts stay\.\n$/);
  assert.doesNotMatch(rendered, /private-project/);
  const second = run(cwd, 200);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /already up to date/);
  const failed = run(cwd, 403);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /HTTP 403/);
  assert.equal(await readFile(file, 'utf8'), rendered);
});
