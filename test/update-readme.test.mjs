import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoint, fetchStats, render, replaceBlock } from '../src/update-readme.mjs';

const marker = '<!--START_SECTION:waka-->';
const end = '<!--END_SECTION:waka-->';
const sample = { total_seconds: 5401, languages: [
  { name: 'TypeScript', total_seconds: 3600, percent: 66.65 },
  { name: 'Markdown', total_seconds: 1800, percent: 33.33 },
  { name: 'Other', total_seconds: 1, percent: 0.02 },
] };

test('canonical stats URL, reverse proxy prefix and trailing v1', () => {
  for (const base of ['https://example.com/prefix', 'https://example.com/prefix/v1/']) {
    assert.equal(endpoint(base, 'last_7_days').href, 'https://example.com/prefix/v1/users/current/stats/last_7_days');
  }
  for (const base of ['', 'http://example.com', 'https://user:pw@example.com', 'https://example.com/?key=foo', 'https://example.com/#frag']) {
    assert.throws(() => endpoint(base, 'last_7_days'));
  }
  assert.throws(() => endpoint('https://example.com', '../heartbeat'));
});

test('API gets Bearer auth and no redirect, retries 522, then returns stats', async () => {
  const statuses = [522, 503, 200];
  const seen = [];
  const result = await fetchStats(endpoint('https://example.com', 'last_7_days'), 'fake', async (url, opt) => {
    assert.equal(url.hostname, 'example.com');
    assert.equal(opt.headers.authorization, 'Bearer fake');
    assert.equal(opt.redirect, 'manual');
    assert.ok(opt.signal instanceof AbortSignal);
    const status = statuses.shift();
    seen.push(status);
    return new Response(JSON.stringify({ data: sample }), { status });
  }, async () => {});
  assert.deepEqual(seen, [522, 503, 200]);
  assert.deepEqual(result, sample);
});

test('403 and redirects halt without retry or exposing response', async () => {
  for (const status of [403, 302]) {
    let calls = 0;
    await assert.rejects(fetchStats(new URL('https://example.com'), 'fake', async () => {
      calls++;
      return new Response('sensitive-response-body', { status });
    }), e => !e.message.includes('sensitive-response-body') && /403|redirected/.test(e.message));
    assert.equal(calls, 1);
  }
});

test('network failure retries at most three times', async () => {
  let calls = 0;
  await assert.rejects(fetchStats(new URL('https://example.com'), 'fake', async () => {
    calls++;
    throw new Error('private network error');
  }, async () => {}), /after 3 attempts/);
  assert.equal(calls, 3);
});

test('format only top languages using the reported percentages', () => {
  const lines = render(sample, 2);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^TypeScript .*1 hr .*66\.65 %$/);
  assert.match(lines[1], /^Markdown .*30 mins .*33\.33 %$/);
  assert.deepEqual(render({ total_seconds: 0, languages: [] }, 5), ['No coding activity in this period.']);
  assert.throws(() => render({ data: [] }, 5), /format/);
  assert.throws(() => render(sample, Infinity), /top_languages/);
});

test('language labels cannot escape the code fence or forge markers', () => {
  const lines = render({ total_seconds: 8, languages: [
    { name: 'x\r\n```<!--END_SECTION:waka-->', total_seconds: 8, percent: 100 },
  ] }, 1);
  assert.doesNotMatch(lines[0].split(/ {2,}/)[0], /[\r\n`<>]/);
  assert.match(lines[0], /<1 min/);
});

test('README preserves untouched bytes and newline style, and is idempotent', () => {
  for (const nl of ['\n', '\r\n']) {
    const prefix = '\ufeff# My README' + nl;
    const suffix = nl + 'contact' + nl;
    const result = replaceBlock(prefix + marker + nl + 'old' + nl + end + suffix, ['new']);
    assert.equal(result, prefix + marker + nl.repeat(2) + '```txt' + nl + 'new' + nl + '```' + nl.repeat(2) + end + suffix);
    assert.equal(replaceBlock(result, ['new']), result);
  }
  for (const bad of ['README without markers', end + marker, marker + marker + end]) {
    assert.throws(() => replaceBlock(bad, ['new']), /marker/);
  }
});
