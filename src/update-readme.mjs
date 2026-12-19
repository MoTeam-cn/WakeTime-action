import { readFile, writeFile } from 'node:fs/promises';

const ranges = new Set(['last_7_days', 'last_30_days', 'last_6_months', 'last_year', 'all_time']);
const retryable = new Set([408, 429, 500, 502, 503, 504, 522, 524]);
const start = '<!--START_SECTION:waka-->';
const end = '<!--END_SECTION:waka-->';

export function endpoint(base, range) {
  if (!ranges.has(range)) throw new Error('Unsupported WakaTime range.');
  let url;
  try { url = new URL(base); } catch { throw new Error('Set WAKATIME_BASE_URL to your self-hosted HTTPS server.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('WAKATIME_BASE_URL must be HTTPS without credentials, query or fragment.');
  }
  const prefix = url.pathname.replace(/\/+$/, '').replace(/\/v1$/, '');
  url.pathname = prefix + '/v1/users/current/stats/' + range;
  return url;
}

export async function fetchStats(url, key, request = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  if (!key?.trim() || /[\r\n]/.test(key)) throw new Error('Set the WAKATIME_SELF_HOSTED_API_KEY secret.');
  for (let attempt = 1; attempt <= 3; attempt++) {
    let response;
    try {
      response = await request(url, {
        headers: { accept: 'application/json', authorization: 'Bearer ' + key },
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      if (attempt === 3) throw new Error('The WakaTime server could not be reached after 3 attempts.');
      await sleep(1000 * attempt);
      continue;
    }
    if (response.ok) {
      try { return (await response.json()).data; }
      catch { throw new Error('WakaTime returned invalid JSON or an incomplete response.'); }
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) {
      throw new Error('WakaTime returned HTTP ' + response.status + '. Check the self-hosted key and read access.');
    }
    if (response.status >= 300 && response.status < 400) {
      throw new Error('WakaTime redirected the request. Set the final HTTPS API URL; the key was not forwarded.');
    }
    if (!retryable.has(response.status) || attempt === 3) {
      throw new Error('WakaTime returned HTTP ' + response.status + '.');
    }
    await sleep(1000 * attempt);
  }
}

function time(seconds) {
  const m = Math.floor(seconds / 60);
  if (m === 0) return '<1 min';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return [h ? h + (h === 1 ? ' hr' : ' hrs') : '', rest ? rest + (rest === 1 ? ' min' : ' mins') : ''].filter(Boolean).join(' ');
}

function label(value) {
  const cleaned = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}`<>]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return [...cleaned].slice(0, 24).join('') || 'Other';
}

export function render(stats, count) {
  if (!Number.isInteger(count) || count < 1 || count > 15) throw new Error('top_languages must be an integer from 1 to 15.');
  if (!stats || !Number.isFinite(stats.total_seconds) || stats.total_seconds < 0 || !Array.isArray(stats.languages)) {
    throw new Error('Unexpected WakaTime stats format; README was not changed.');
  }
  const languages = stats.languages.map(row => {
    if (!row || typeof row.name !== 'string' || !Number.isFinite(row.total_seconds) || row.total_seconds < 0
      || !Number.isFinite(row.percent) || row.percent < 0 || row.percent > 100) {
      throw new Error('Unexpected WakaTime language format; README was not changed.');
    }
    return { name: label(row.name), seconds: row.total_seconds, percent: row.percent };
  }).filter(row => row.seconds > 0).sort((a, b) => b.seconds - a.seconds || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).slice(0, count);
  if (!languages.length) return ['No coding activity in this period.'];
  const width = Math.max(...languages.map(row => row.name.length));
  return languages.map(({ name, seconds, percent }) => {
    const filled = Math.round(percent / 4);
    return name.padEnd(width) + '  ' + time(seconds).padEnd(18) + '  ' +
      '█'.repeat(filled) + '░'.repeat(25 - filled) + '  ' + percent.toFixed(2).padStart(6) + ' %';
  });
}

export function replaceBlock(readme, lines) {
  const a = readme.indexOf(start);
  const b = readme.indexOf(end);
  if (a < 0 || b <= a || readme.lastIndexOf(start) !== a || readme.lastIndexOf(end) !== b) {
    throw new Error('Expected exactly one ordered WakaTime marker pair in README.md.');
  }
  const eol = readme.includes('\r\n') ? '\r\n' : '\n';
  return readme.slice(0, a + start.length) + [ '', '', '```txt', ...lines, '```', '', '' ].join(eol) + readme.slice(b);
}

async function main() {
  const path = 'README.md';
  const original = await readFile(path, 'utf8');
  replaceBlock(original, []); // Fail before any API request when the markers are wrong.
  const url = endpoint(process.env.WAKA_BASE, process.env.WAKA_RANGE);
  const stats = await fetchStats(url, process.env.WAKA_KEY);
  const next = replaceBlock(original, render(stats, Number(process.env.WAKA_TOP)));
  if (next === original) {
    console.log('README.md is already up to date.');
    return;
  }
  await writeFile(path, next, 'utf8');
  console.log('Updated the WakaTime block in README.md.');
}

if (process.env.WAKA_README_RUN === '1') {
  try { await main(); }
  catch (error) {
    console.error(error.code ? 'Could not read or update README.md.' : error.message);
    process.exitCode = 1;
  }
}
